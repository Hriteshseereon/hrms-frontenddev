// Applies the organisation's colours (Super Admin decides) to the document. Rendered once inside each portal shell.
import { useEffect } from "react";
import { useActiveOrgId } from "@/features/organization/data/group-data";
import { useCompanyBranding } from "@/components/brand/company-branding";
import {
  forDarkMode,
  darken,
  isValidHex,
  useOrgTheme,
  DEFAULT_ORG_THEME,
} from "@/features/administration/data/appearance";

function useAppearance() {
  const orgId = useActiveOrgId();
  const orgTheme = useOrgTheme(orgId);
  // The company's own colour (set by the Super Admin at registration) wins for everyone inside that company.
  const companyColor = useCompanyBranding().color;
  const theme = isValidHex(companyColor ?? "")
    ? { ...orgTheme, primary: companyColor, primaryDark: darken(companyColor, 0.12) }
    : orgTheme;
  useEffect(() => {
    const root = document.documentElement;
    const isDefault =
      theme.primary.toLowerCase() === DEFAULT_ORG_THEME.primary.toLowerCase() &&
      theme.primaryDark.toLowerCase() === DEFAULT_ORG_THEME.primaryDark.toLowerCase() &&
      theme.gold.toLowerCase() === DEFAULT_ORG_THEME.gold.toLowerCase();
    const vars = isDefault
      ? {
          "--org-primary": "",
          "--org-primary-dark": "",
          "--org-gold": "",
          "--org-primary-dm": "",
          "--org-primary-dark-dm": "",
          "--org-gold-dm": "",
        }
      : {
          "--org-primary": theme.primary,
          "--org-primary-dark": theme.primaryDark,
          "--org-gold": theme.gold,
          "--org-primary-dm": forDarkMode(theme.primary, 0.7),
          "--org-primary-dark-dm": forDarkMode(theme.primaryDark, 0.3),
          "--org-gold-dm": forDarkMode(theme.gold, 0.78),
        };
    Object.entries(vars).forEach(([k, v]) =>
      v ? root.style.setProperty(k, v) : root.style.removeProperty(k),
    );
    root.style.setProperty(
      "--radius",
      theme.radius === "compact" ? "0.5rem" : theme.radius === "rounded" ? "1rem" : "0.75rem",
    );
    return () => {
      [
        "--org-primary",
        "--org-primary-dark",
        "--org-gold",
        "--org-primary-dm",
        "--org-primary-dark-dm",
        "--org-gold-dm",
      ].forEach((k) => root.style.removeProperty(k));
    };
  }, [theme.primary, theme.primaryDark, theme.gold, theme.radius]);
}

/** Puts the organisation's colours on the page; renders nothing. */
export function AppearanceStyles() {
  useAppearance();
  return null;
}
