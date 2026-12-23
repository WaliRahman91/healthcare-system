import { useCallback, useEffect, useRef, useState } from "react";

import api, { errorMessage } from "../services/api.js";

/**
 * Load data with GET and keep it up to date when the url or params change.
 * Pass null as url to load nothing.
 */
export default function useFetch(url, params) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(url) });
  const latestRequest = useRef(0);
  const key = JSON.stringify(params ?? {});

  const reload = useCallback(async () => {
    if (!url) return;
    const request = ++latestRequest.current;
    setState((previous) => ({ ...previous, loading: true }));
    try {
      const { data } = await api.get(url, { params: JSON.parse(key) });
      // Ignore an old answer that arrives after a newer request has started.
      if (request === latestRequest.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (request === latestRequest.current) {
        setState({ data: null, error: errorMessage(error), loading: false });
      }
    }
  }, [url, key]);

  useEffect(() => {
    reload();
    return () => {
      latestRequest.current++;
    };
  }, [reload]);

  return { ...state, reload };
}
