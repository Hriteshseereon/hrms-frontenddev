import { useMemo, useState } from "react";
import {
  CalendarDays,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Wallet,
  Sparkles,
  PartyPopper,
  Sun,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useEmployeeHolidays } from "@/features/organization/data/employeeHolidayAdapter";
import {
  TONES,
  HOLIDAY_TYPES,
  holidayTone,
  Panel,
  StatTile,
  Pill,
  FilterChips,
  DateChip,
  EmptyNote,
  pad,
  todayIso,
  parseIso,
  fmtDate,
  dayDiff,
  whenText,
} from "@/features/leave/components/emp-kit";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Friday or Monday holiday → a long weekend with Saturday and Sunday. */
const longWeekend = (iso) => {
  const day = parseIso(iso)?.getDay();
  return day === 5 || day === 1;
};

/* ------------------------------------------------------------------ pieces */

function YearSwitch({ years, year, onChange }) {
  const i = years.indexOf(year);
  const btn =
    "grid h-8 w-8 place-items-center rounded-lg transition hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="bg-card border-border inline-flex items-center gap-1 rounded-xl border p-1 shadow-sm">
      <button
        type="button"
        className={btn}
        disabled={i <= 0}
        onClick={() => onChange(years[i - 1])}
        aria-label="Previous year"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-[64px] text-center text-sm font-extrabold tabular-nums">{year}</span>
      <button
        type="button"
        className={btn}
        disabled={i >= years.length - 1}
        onClick={() => onChange(years[i + 1])}
        aria-label="Next year"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function Legend() {
  return (
    <div className="text-muted-foreground flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[11.5px]">
      {HOLIDAY_TYPES.map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${TONES[t.tone].fill}`} /> {t.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="border-primary bg-primary/10 h-2.5 w-2.5 rounded-full border-[1.5px]" />{" "}
        Today
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="bg-muted h-2.5 w-2.5 rounded-full" /> Weekend
      </span>
    </div>
  );
}

/** Month grid, Monday first. Each holiday is a chip in its type colour (a dot on phones). */
function MonthCalendar({ year, month, byDate, onShift }) {
  const today = todayIso();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const prefix = `${year}-${pad(month + 1)}`;
  const mark = TONES.orange;

  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 rounded-xl p-1.5 ${mark.soft}`}>
        <button
          type="button"
          onClick={() => onShift(-1)}
          aria-label="Previous month"
          className={`bg-card grid h-[30px] w-[30px] place-items-center rounded-lg transition hover:opacity-80 ${mark.ink}`}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className={`flex-1 text-center text-[14.5px] font-extrabold ${mark.ink}`}>
          {MONTHS[month]} {year}
        </span>
        <button
          type="button"
          onClick={() => onShift(1)}
          aria-label="Next month"
          className={`bg-card grid h-[30px] w-[30px] place-items-center rounded-lg transition hover:opacity-80 ${mark.ink}`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {DOW.map((d, i) => (
          <span
            key={d}
            className={`pb-1 text-center text-[11px] font-bold uppercase ${i > 4 ? mark.ink : "text-muted-foreground"}`}
          >
            <span className="sm:hidden">{d[0]}</span>
            <span className="hidden sm:inline">{d}</span>
          </span>
        ))}
        {cells.map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />;
          const iso = `${prefix}-${pad(day)}`;
          const list = byDate.get(iso) ?? [];
          const isToday = iso === today;
          const weekend = i % 7 > 4;
          const first = list[0];
          return (
            <div
              key={iso}
              title={list.map((h) => `${h.name} (${h.type})`).join("\n") || undefined}
              className={`flex min-h-[52px] min-w-0 flex-col rounded-xl border p-1 sm:min-h-[84px] sm:p-1.5 ${
                isToday
                  ? "border-primary bg-primary/5 border-[1.5px]"
                  : first
                    ? `${holidayTone(first.type).soft} border-transparent`
                    : weekend
                      ? "bg-muted/50 border-transparent"
                      : "border-border"
              }`}
            >
              <span
                className={`text-[12.5px] tabular-nums ${
                  isToday
                    ? "text-primary font-extrabold"
                    : first
                      ? `${holidayTone(first.type).ink} font-extrabold`
                      : weekend
                        ? "text-muted-foreground font-medium"
                        : "font-semibold"
                }`}
              >
                {day}
              </span>
              <div className="mt-auto space-y-0.5">
                {list.map((h) => (
                  <div key={h.id} className="min-w-0">
                    <span
                      className={`mx-auto block h-1.5 w-1.5 rounded-full sm:hidden ${holidayTone(h.type).fill}`}
                    />
                    <span
                      className={`hidden truncate rounded-md px-1.5 py-0.5 text-[10.5px] leading-tight font-bold text-white sm:block dark:text-[#111] ${holidayTone(h.type).fill}`}
                    >
                      {h.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <Legend />
    </div>
  );
}

function NextHoliday({ holiday, loading }) {
  if (loading) return <Skeleton className="h-[148px] rounded-2xl" />;
  if (!holiday) {
    return (
      <Panel title="Next holiday">
        <EmptyNote icon={PartyPopper} title="No upcoming holidays">
          Nothing left on the published calendar.
        </EmptyNote>
      </Panel>
    );
  }
  const t = holidayTone(holiday.type);
  const diff = dayDiff(holiday.from);
  const d = parseIso(holiday.from);
  return (
    <Panel title="Next holiday">
      <div className="flex items-center gap-4">
        <div
          className={`grid h-[74px] w-[74px] shrink-0 place-content-center rounded-2xl text-center ${t.soft} ${t.ink}`}
        >
          <div className="text-[28px] leading-none font-extrabold">{d.getDate()}</div>
          <div className="mt-1 text-[11px] font-bold uppercase">
            {d.toLocaleDateString("en-GB", { month: "short" })}
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="truncate text-[17px] font-bold">{holiday.name}</div>
          <div className="text-muted-foreground text-[13px]">
            {d.toLocaleDateString("en-GB", { weekday: "long" })}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <Pill tone="green" dot>
              {whenText(diff)}
            </Pill>
            <Pill tone={HOLIDAY_TYPES.find((x) => x.key === holiday.type)?.tone ?? "orange"}>
              {holiday.type}
            </Pill>
          </div>
        </div>
      </div>
      {longWeekend(holiday.from) && (
        <div className="bg-muted mt-3.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] font-semibold">
          <Sun className="h-4 w-4 text-orange-600 dark:text-orange-400" />
          Long weekend — falls on a {d.toLocaleDateString("en-GB", { weekday: "long" })}
        </div>
      )}
    </Panel>
  );
}

/** Twelve months with their holiday count; a click opens that month in the calendar. */
function YearGlance({ year, holidays, month, onPick }) {
  const now = new Date();
  return (
    <Panel title="Year at a glance" subtitle={`${holidays.length} holidays in ${year}`}>
      <div className="grid flex-1 auto-rows-fr grid-cols-3 gap-2">
        {MONTHS.map((m, i) => {
          const items = holidays.filter((h) => parseIso(h.from).getMonth() === i);
          const current = year === now.getFullYear() && i === now.getMonth();
          const on = i === month;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onPick(i)}
              className={`flex flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                on
                  ? "border-primary bg-primary/5 border-[1.5px]"
                  : "border-border hover:border-primary/40"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[12px] font-bold ${current ? "text-primary" : on ? "" : "text-muted-foreground"}`}
                >
                  {m.slice(0, 3)}
                </span>
                {items.length > 0 && (
                  <span className="text-[12px] font-extrabold tabular-nums">{items.length}</span>
                )}
              </div>
              <div className="mt-1 flex h-2 items-center gap-1">
                {items.length ? (
                  items
                    .slice(0, 5)
                    .map((h) => (
                      <span
                        key={h.id}
                        className={`h-2 w-2 rounded-full ${holidayTone(h.type).fill}`}
                      />
                    ))
                ) : (
                  <span className="bg-muted h-[3px] w-4 rounded-full" />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function HolidayRow({ h }) {
  const diff = dayDiff(h.from);
  const tone = HOLIDAY_TYPES.find((x) => x.key === h.type)?.tone ?? "orange";
  const passed = diff < 0;
  return (
    <div
      className={`border-border flex items-center gap-3 border-b py-2.5 ${passed ? "opacity-60" : ""}`}
    >
      <DateChip iso={h.from} tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold">{h.name}</div>
        <div className="text-muted-foreground truncate text-xs">
          {fmtDate(h.from, { short: true }).split(",")[0]} · {h.type} · {h.paid ? "Paid" : "Unpaid"}
          {!passed && longWeekend(h.from) ? " · Long weekend" : ""}
        </div>
      </div>
      {passed ? (
        <span className="text-muted-foreground shrink-0 text-xs font-semibold">Passed</span>
      ) : (
        <Pill tone={diff <= 7 ? "green" : "slate"}>{whenText(diff)}</Pill>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ page */

function EmpHolidays() {
  // Single source: the holiday calendars (National / State / Optional) from Master Data, GET
  // /attendance/holiday-calendars. The backend returns only the calendars in the employee's scope.
  const { holidays, loading } = useEmployeeHolidays();
  const now = new Date();
  const thisYear = now.getFullYear();

  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(now.getMonth());
  const [filter, setFilter] = useState("upcoming");

  // Years that have a published calendar, plus this year and the one on screen.
  const years = useMemo(() => {
    const set = new Set(holidays.map((h) => Number(String(h.from).slice(0, 4))).filter(Boolean));
    set.add(thisYear);
    set.add(year);
    return [...set].sort((a, b) => a - b);
  }, [holidays, thisYear, year]);

  const byDate = useMemo(() => {
    const map = new Map();
    holidays.forEach((h) => map.set(h.from, [...(map.get(h.from) ?? []), h]));
    return map;
  }, [holidays]);

  const ofYear = useMemo(
    () => holidays.filter((h) => String(h.from).startsWith(String(year))),
    [holidays, year],
  );
  const upcoming = ofYear.filter((h) => dayDiff(h.from) >= 0);
  const next = holidays.find((h) => dayDiff(h.from) >= 0);
  const paid = ofYear.filter((h) => h.paid).length;
  const optional = ofYear.filter((h) => h.type === "Optional").length;

  const pickYear = (y) => {
    setYear(y);
    setMonth(y === thisYear ? now.getMonth() : 0);
  };
  const shift = (dir) => {
    const d = new Date(year, month + dir, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const shown = ofYear.filter((h) =>
    filter === "all" ? true : filter === "upcoming" ? dayDiff(h.from) >= 0 : h.type === filter,
  );
  const groups = MONTHS.map((m, i) => ({
    month: m,
    items: shown.filter((h) => parseIso(h.from).getMonth() === i),
  })).filter((g) => g.items.length);

  const filters = [
    { key: "upcoming", label: "Upcoming", count: upcoming.length },
    { key: "all", label: "All", count: ofYear.length },
    ...HOLIDAY_TYPES.map((t) => ({
      key: t.key,
      label: t.label,
      count: ofYear.filter((h) => h.type === t.key).length,
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <CalendarDays className="text-primary h-6 w-6" /> Holiday calendar
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Public, state and optional holidays published for your branch.
          </p>
        </div>
        <YearSwitch years={years} year={year} onChange={pickYear} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile
          icon={CalendarDays}
          tone="orange"
          label="Holidays"
          value={loading ? null : ofYear.length}
          note={`in ${year}`}
        />
        <StatTile
          icon={CalendarClock}
          tone="green"
          label="Upcoming"
          value={loading ? null : upcoming.length}
          note={upcoming[0] ? `Next: ${upcoming[0].name}` : "None left this year"}
        />
        <StatTile
          icon={Wallet}
          tone="teal"
          label="Paid"
          value={loading ? null : paid}
          note={`${ofYear.length - paid} unpaid`}
        />
        <StatTile
          icon={Sparkles}
          tone="violet"
          label="Optional"
          value={loading ? null : optional}
          note="Restricted holidays"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Calendar" subtitle="Holidays by month">
          {loading ? (
            <Skeleton className="h-[420px] rounded-xl" />
          ) : (
            <MonthCalendar year={year} month={month} byDate={byDate} onShift={shift} />
          )}
        </Panel>
        <div className="flex flex-col gap-6 [&>*:last-child]:flex-1">
          <NextHoliday holiday={next} loading={loading} />
          <YearGlance
            year={year}
            holidays={ofYear}
            month={month}
            onPick={(m) => {
              setMonth(m);
            }}
          />
        </div>
      </div>

      <Panel title={`Holidays in ${year}`} subtitle="Grouped by month">
        <div className="mb-3">
          <FilterChips options={filters} value={filter} onChange={setFilter} />
        </div>
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        ) : groups.length === 0 ? (
          <EmptyNote icon={CalendarDays} title="No holidays to show">
            {holidays.length === 0
              ? "No holiday calendar has been published for your branch yet."
              : "Try another filter or year."}
          </EmptyNote>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.month}>
                <div className="text-muted-foreground flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase">
                  {g.month}
                  <span className="bg-border h-px flex-1" />
                  {g.items.length}
                </div>
                <div className="grid gap-x-8 md:grid-cols-2">
                  {g.items.map((h) => (
                    <HolidayRow key={h.id} h={h} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

export default EmpHolidays;
