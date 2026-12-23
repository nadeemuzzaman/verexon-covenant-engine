// Currencies a workspace can keep its books in and display in. Pure: safe in client components.

export const CURRENCIES = [
  { code: "USD", name: "US dollar" },
  { code: "AED", name: "UAE dirham" },
  { code: "SAR", name: "Saudi riyal" },
  { code: "QAR", name: "Qatari riyal" },
  { code: "KWD", name: "Kuwaiti dinar" },
  { code: "BHD", name: "Bahraini dinar" },
  { code: "OMR", name: "Omani rial" },
  { code: "PKR", name: "Pakistani rupee" },
  { code: "GBP", name: "British pound" },
  { code: "EUR", name: "Euro" },
  { code: "INR", name: "Indian rupee" },
  { code: "EGP", name: "Egyptian pound" },
  { code: "JOD", name: "Jordanian dinar" },
  { code: "TRY", name: "Turkish lira" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "CHF", name: "Swiss franc" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "ZAR", name: "South African rand" },
] as const
export type CurrencyCode = (typeof CURRENCIES)[number]["code"]

export const isCurrency = (c: unknown): c is CurrencyCode => typeof c === "string" && CURRENCIES.some((x) => x.code === c)

