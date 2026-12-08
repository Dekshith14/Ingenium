import { useEffect, useState } from "react";
import { getStoredToken } from "@/integrations/backend/client";

const API_BASE =
  import.meta.env.VITE_API_URL ??
  import.meta.env.VITE_API_BASE_URL ??
  "http://localhost:8000";

export function useAuthorizedVideoUrl(
  rawUrl: string | null | undefined,
  inviteToken?: string | null
) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!rawUrl || rawUrl.startsWith("s3://")) {
      setBlobUrl(null);
      setError(Boolean(rawUrl && rawUrl.startsWith("s3://")));
      return;
    }

    const isExternal =
      rawUrl.startsWith("http") && !rawUrl.startsWith(API_BASE);
    if (isExternal) {
      setBlobUrl(rawUrl);
      setError(false);
      return;
    }

    const targetUrl = rawUrl.startsWith("http")
      ? rawUrl
      : `${API_BASE}${rawUrl}`;

    const headers: Record<string, string> = {};
    const jwt = getStoredToken();
    if (jwt) {
      headers["Authorization"] = `Bearer ${jwt}`;
    } else if (inviteToken) {
      headers["x-invite-token"] = inviteToken;
    }

    const controller = new AbortController();
    let objectUrl: string | null = null;
    setError(false);

    fetch(targetUrl, { headers, signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Video fetch failed: ${res.status}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setBlobUrl(null);
        setError(true);
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [rawUrl, inviteToken]);

  return { src: blobUrl, fetchError: error };
}
