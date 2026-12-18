import { cookies } from "next/headers";
import { DICT, asLang, type Lang } from "./i18n";

/** Language chosen with the toggle (cookie "lang"), English by default. */
export async function getLang(): Promise<{ lang: Lang; t: (typeof DICT)["en"] }> {
  const lang = asLang((await cookies()).get("lang")?.value);
  return { lang, t: DICT[lang] };
}
