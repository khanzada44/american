"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";

const ZE_KEY = "832e42ad-4c5d-4c97-8f07-1e27982ea22a";

/* ------------------------------------------------------------------
   What this does
   - Zendesk shows the full address of the page (with ?utm_term=…,
     ?gclid=…, keywords etc.). Before the widget loads we remove the
     "?…" part from the address bar, so Zendesk only sees the clean
     page address, e.g. https://site.com/book-publishing
   - We wait for Google tag (GA4 / Ads) to read those values first,
     so ad tracking still works.
   - The original "?…" part is saved in sessionStorage
     ("landing_query") in case a form needs the UTM values.
   - Every time the visitor changes page we tell Zendesk the page
     NAME (e.g. "Book Publishing") and the clean address.
------------------------------------------------------------------- */

/* "Book Publishing Services | Publish Your Books Today" -> "Book Publishing Services"
   "/book-publishing" -> "Book Publishing" (used if the page has no title) */
function pageName(pathname) {
  const fromTitle = (document.title || "").split(/\s[|–-]\s/)[0].trim();
  if (fromTitle) return fromTitle;
  if (!pathname || pathname === "/") return "Home";
  const last = pathname.replace(/\/+$/, "").split("/").pop() || "";
  return last.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function cleanUrl() {
  return window.location.origin + window.location.pathname;
}

/* Remove "?…" from the address bar (keeps the page and any #section). */
function stripQuery() {
  const { search, pathname, hash } = window.location;
  if (!search) return;
  try {
    sessionStorage.setItem("landing_query", search);
  } catch {
    /* storage blocked: nothing to save */
  }
  window.history.replaceState(window.history.state, "", pathname + hash);
}

/* Google tag has read the URL once gtag.js has loaded and run. */
function googleTagReady() {
  return Boolean(window.google_tag_manager || window.google_tag_data);
}

export default function ZendeskWidget() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false); // true = safe to load Zendesk
  const openedRef = useRef(false);

  // 1. wait for Google tag (max 4s), then clean the address and allow Zendesk to load
  useEffect(() => {
    let waited = 0;
    const timer = window.setInterval(() => {
      waited += 200;
      if (googleTagReady() || waited >= 4000) {
        window.clearInterval(timer);
        stripQuery();
        setReady(true);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  // tell Zendesk which page the visitor is on (name + clean address)
  const sendPage = () => {
    const zE = window.zE;
    if (typeof zE !== "function") return;
    try {
      zE("webWidget", "updatePath", { url: cleanUrl(), title: pageName(window.location.pathname) });
    } catch (error) {
      console.error("Zendesk updatePath error:", error);
    }
  };

  const openWidget = () => {
    const zE = window.zE;
    if (typeof zE !== "function") return false;
    try {
      zE(() => {
        try {
          sendPage();
          if (!openedRef.current) {
            zE("webWidget", "open");
            openedRef.current = true;
          }
        } catch (error) {
          console.error("Zendesk open error:", error);
        }
      });
      return true;
    } catch (error) {
      console.error("Zendesk initialization error:", error);
      return false;
    }
  };

  // 2. after Zendesk loads: open it (as before) and send the first page name
  useEffect(() => {
    if (!ready) return undefined;
    let attempts = 0;
    const interval = window.setInterval(() => {
      attempts++;
      if (openWidget() || attempts >= 30) window.clearInterval(interval);
    }, 300);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // 3. on every page change: clean the address and send the new page name
  useEffect(() => {
    if (!ready) return undefined;
    stripQuery();
    // Next.js updates document.title just after the route changes
    const t = window.setTimeout(sendPage, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, ready]);

  if (!ready) return null;

  return (
    <Script
      id="ze-snippet"
      src={`https://static.zdassets.com/ekr/snippet.js?key=${ZE_KEY}`}
      strategy="afterInteractive"
      onLoad={openWidget}
    />
  );
}