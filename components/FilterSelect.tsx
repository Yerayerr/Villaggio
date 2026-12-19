"use client";
import { useRouter, useSearchParams } from "next/navigation";

/** A dropdown that updates one query parameter as soon as it changes. */
export default function FilterSelect({ name, label, value, options }: { name: string; label: string; value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <label className="filter">
      <span className="muted tiny">{label}</span>
      <select
        className="btn btn-outline select"
        value={value}
        onChange={(e) => {
          const p = new URLSearchParams(params.toString());
          if (e.target.value === "all") p.delete(name);
          else p.set(name, e.target.value);
          router.push("?" + p.toString());
        }}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
