export async function safeParseJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<T> {
  const rawText = await res.text();
  let parsed: unknown = null;

  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    const snippet = rawText.replace(/\s+/g, " ").trim().slice(0, 120);
    if (res.status === 404) {
      throw new Error(
        `Endpoint API tidak ditemukan (HTTP 404). Jika di-deploy ke Vercel, pastikan vercel.json dan api/index.ts ikut terunggah. (${snippet})`
      );
    }
    throw new Error(
      `Server mengembalikan respons non-JSON (HTTP ${res.status}): ${
        snippet || "Kosong"
      }`
    );
  }

  if (!res.ok) {
    const errObj = parsed as { error?: string };
    throw new Error(
      errObj?.error || `Permintaan gagal dengan status HTTP ${res.status}.`
    );
  }

  return parsed as T;
}
