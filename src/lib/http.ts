export interface FetchJsonOptions extends RequestInit {
  retries?: number;
  retryDelayMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJson<T = any>(
  input: RequestInfo | URL,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { retries = 0, retryDelayMs = 1500, ...init } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(input, init);
      const text = await res.text();
      const trimmed = text.trim();

      let data: any = null;
      let isValidJson = false;

      if (trimmed.length === 0) {
        data = {};
        isValidJson = true;
      } else {
        try {
          data = JSON.parse(trimmed);
          isValidJson = true;
        } catch {
          isValidJson = false;
        }
      }

      if (!isValidJson) {
        const shouldRetry =
          attempt < retries &&
          (res.status === 0 || res.status === 404 || res.status >= 500 || trimmed.startsWith('<!') || trimmed.startsWith('The page'));

        if (shouldRetry) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }

        throw new Error(
          res.status >= 500 || res.status === 404 || trimmed.startsWith('The page')
            ? `Layanan server sedang disiapkan atau sementara tidak dapat dijangkau (HTTP ${res.status || 'koneksi'}). Silakan coba lagi sebentar.`
            : `Respons server tidak berformat JSON (HTTP ${res.status}).`
        );
      }

      if (!res.ok) {
        if (attempt < retries && res.status >= 500) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        const errMessage =
          (typeof data?.error === 'string' && data.error) ||
          data?.error?.message ||
          data?.message ||
          `Permintaan gagal (HTTP ${res.status}).`;
        throw new Error(errMessage);
      }

      return data as T;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const isNetworkError =
        lastError.name === 'TypeError' ||
        lastError.message.includes('Failed to fetch') ||
        lastError.message.includes('NetworkError');
      if (attempt < retries && isNetworkError) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('Gagal terhubung ke server.');
}
