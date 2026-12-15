// Asset tag and serial number must be unique in the company: asks the server while they are typed.
import { useCallback, useEffect, useState } from "react";
import { assetRegisterApi } from "@/api/assetAssignmentApi";

/** `{ tag, serial, recheck }`: why the typed value is taken, "" when it is free or not yet answered. */
export function useAssetIdentityCheck(signedIn, tag, serial) {
  const [answer, setAnswer] = useState({ tag: "", serial: "", found: {} });
  const [version, setVersion] = useState(0);
  const t = tag.trim();
  const s = serial.trim();

  useEffect(() => {
    if (!signedIn || (!t && !s)) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      assetRegisterApi
        .check({ tag: t, serial_number: s })
        .then((found) => alive && setAnswer({ tag: t, serial: s, found }))
        // Saving checks again on the server, so a failed look-up only loses the early warning.
        .catch(() => {});
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [signedIn, t, s, version]);

  const recheck = useCallback(() => setVersion((v) => v + 1), []);
  // An answer counts only for the value it was asked about.
  return {
    tag: (answer.tag === t && answer.found.tag) || "",
    serial: (answer.serial === s && answer.found.serial_number) || "",
    recheck,
  };
}
