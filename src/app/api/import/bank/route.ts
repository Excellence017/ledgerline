import { parseBankCsv } from "@/core/bankCsv";
import { HttpError, json, withTelemetry } from "@/lib/api";
import { importBankLines } from "@/lib/repo";

export const dynamic = "force-dynamic";

const MAX_BYTES = 20 * 1024 * 1024;

/** Accepts multipart/form-data (field "file") or a raw text/csv body. Whole-file validation. */
export const POST = withTelemetry("/api/import/bank", async (req) => {
  const t0 = performance.now();
  const type = req.headers.get("content-type") ?? "";
  let text: string;
  if (type.startsWith("multipart/form-data")) {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Field 'file' is missing");
    if (file.size > MAX_BYTES) throw new HttpError(413, "File is larger than 20 MB");
    text = await file.text();
  } else {
    text = await req.text();
    if (text.length > MAX_BYTES) throw new HttpError(413, "Body is larger than 20 MB");
  }
  const parsed = parseBankCsv(text);
  if (!parsed.ok) throw new HttpError(400, "Statement rejected as a whole", parsed.errors);
  const result = await importBankLines(parsed.lines);
  return json({ ...result, ms: performance.now() - t0 });
});
