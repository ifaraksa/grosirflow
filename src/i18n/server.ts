import { cookies } from "next/headers";
import { LOCALE_COOKIE_NAME, type Locale } from "./types";
import { idDictionary } from "./dictionaries/id";
import { enDictionary } from "./dictionaries/en";

export async function getServerLocale(): Promise<Locale> {
  const store = await cookies();
  const val = store.get(LOCALE_COOKIE_NAME)?.value;
  return val === "en" ? "en" : "id";
}

export function getDictionary(locale: Locale) {
  return locale === "en" ? enDictionary : idDictionary;
}
