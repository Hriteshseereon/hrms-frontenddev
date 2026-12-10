// The frame of the public career pages (the list of open jobs and a job's apply page): header and footer.
// Always light: these are standalone pages, independent of the workspace theme.
import Link from "@/lib/router";

/** `home`: the address of the company's list of open jobs, when it is known. */
export default function CareersShell({ company = "", theme = "#1a73e8", home, children }) {
  const brand = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#0d1b30] text-base font-semibold text-white">
        {(company.trim()[0] ?? "C").toUpperCase()}
      </span>
      <span className="min-w-0 truncate text-base font-semibold">{company || "Careers"}</span>
      {company && (
        <span className="border-l border-[#cdd4df] pl-3 text-sm text-[#55607a]">Careers</span>
      )}
    </>
  );
  return (
    <div
      className="flex min-h-dvh flex-col bg-[#f3f5f8] font-sans text-[#1b2433]"
      style={{ "--t": theme, colorScheme: "light" }}
    >
      <header className="border-b border-[#e3e7ee] bg-white">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-3 px-4 sm:px-6">
          {home ? (
            <Link href={home} className="flex min-w-0 items-center gap-3">
              {brand}
            </Link>
          ) : (
            brand
          )}
          {home && (
            <Link
              href={home}
              className="ml-auto shrink-0 text-sm font-medium text-[#55607a] hover:text-[#1b2433]"
            >
              All open positions
            </Link>
          )}
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-[#e3e7ee] bg-white">
        <div className="mx-auto max-w-[1320px] px-4 py-5 text-xs text-[#6b7686] sm:px-6">
          © {new Date().getFullYear()} {company || "Careers"}. All rights reserved. We are an equal
          opportunity employer.
        </div>
      </footer>
    </div>
  );
}

/** The dark navy-to-theme gradient of the band, shared with the buttons that should match it. */
export const BAND_BACKGROUND =
  "linear-gradient(115deg, #0a1424 0%, #11264a 62%, color-mix(in srgb, var(--t) 45%, #11264a) 100%)";

/** The dark band under the header. */
export function CareersBand({ children }) {
  return (
    <section className="text-white" style={{ background: BAND_BACKGROUND }}>
      <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:py-11">{children}</div>
    </section>
  );
}
