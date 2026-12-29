// "Current location" of the public apply forms: country, then its states, then that state's cities.
// The lists are fetched as they are needed (from jsDelivr). The API keeps one text: "City, State, Country".
import { useEffect, useState } from "react";
import {
  getCitiesOfState,
  getCountries,
  getStatesOfCountry,
} from "@countrystatecity/countries-browser";
import SearchableSelect from "@/features/recruitment/components/SearchableSelect";

const byName = (rows) => [...rows].sort((a, b) => a.name.localeCompare(b.name));

/** The list `load(...codes)` gives, once every code is chosen: { rows, loading, failed }. */
function useList(load, ...codes) {
  const key = codes.join("/");
  const ready = codes.every(Boolean);
  const [result, setResult] = useState({});

  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    load(...key.split("/").filter(Boolean)).then(
      (rows) => live && setResult({ key, rows: byName(rows) }),
      () => live && setResult({ key, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [load, key, ready]);

  // A result of an earlier choice is not shown for the new one.
  const current = ready && result.key === key ? result : null;
  return {
    rows: current?.rows ?? [],
    loading: ready && !current,
    failed: Boolean(current?.failed),
  };
}

/**
 * `onChange` gets the text once the city is chosen (or the last list the place has: some countries have no states,
 * some states no cities). An optional field also keeps a partly chosen place. Remount it (`key`) to clear it.
 */
export default function LocationSelect({
  id,
  value,
  onChange,
  required,
  invalid,
  className,
  textClassName = className,
  maxLength,
}) {
  const [country, setCountry] = useState(null);
  const [state, setState] = useState(null);
  const [city, setCity] = useState("");

  const countries = useList(getCountries);
  const states = useList(getStatesOfCountry, ...(country ? [country.iso2] : [""]));
  const cities = useList(getCitiesOfState, country?.iso2 ?? "", state?.iso2 ?? "");

  const noStates = Boolean(country) && !states.loading && !states.failed && !states.rows.length;
  const noCities = Boolean(state) && !cities.loading && !cities.failed && !cities.rows.length;
  const complete = Boolean(city) || noStates || noCities;
  const chosen = [city, state?.name, country?.name].filter(Boolean).join(", ");
  const text = complete || !required ? chosen : "";

  const failed = countries.failed || states.failed || cities.failed;
  useEffect(() => {
    // Nothing is sent up before a choice, or while the candidate types in the fallback box.
    if (country && !failed && text !== value) onChange(text);
  }, [country, failed, text, value, onChange]);

  if (failed)
    return (
      <input
        id={id}
        className={textClassName}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        placeholder="City, state, country"
        aria-invalid={invalid}
      />
    );

  const select = (label, list, props, placeholder = label) => (
    <SearchableSelect
      label={label}
      placeholder={list.loading ? "Loading…" : placeholder}
      disabled={!list.rows.length}
      invalid={invalid}
      className={className}
      {...props}
    />
  );
  const byCode = (rows) => rows.map((r) => ({ value: r.iso2, label: r.name }));

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {select("Country", countries, {
        id,
        value: country?.iso2 ?? "",
        options: byCode(countries.rows),
        onChange: (code) => {
          setCountry(countries.rows.find((c) => c.iso2 === code) ?? null);
          setState(null);
          setCity("");
          if (!code) onChange("");
        },
      })}
      {select(
        "State",
        states,
        {
          value: state?.iso2 ?? "",
          options: byCode(states.rows),
          onChange: (code) => {
            setState(states.rows.find((s) => s.iso2 === code) ?? null);
            setCity("");
          },
        },
        noStates ? "No states" : "State",
      )}
      {select(
        "City",
        cities,
        {
          value: city,
          options: [...new Set(cities.rows.map((c) => c.name))].map((name) => ({
            value: name,
            label: name,
          })),
          onChange: setCity,
        },
        noCities ? "No cities" : "City",
      )}
    </div>
  );
}
