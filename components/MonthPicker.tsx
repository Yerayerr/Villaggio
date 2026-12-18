"use client";
import { useRouter, useSearchParams } from "next/navigation";

export default function MonthPicker({ months, value }: { months: { value: string; label: string }[]; value: string }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <select
      className="btn btn-outline select"
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(params.toString());
        p.set("month", e.target.value.slice(0, 7));
        router.push("?" + p.toString());
      }}
    >
      {months.map((m) => (
        <option key={m.value} value={m.value}>{m.label}</option>
      ))}
    </select>
  );
}
