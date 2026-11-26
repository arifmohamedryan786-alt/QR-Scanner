import {
  QrParseResult,
  ResultType,
  ParsedWifi,
  ParsedEmail,
  ParsedPhone,
  ParsedVCard,
  ParsedSms,
  ParsedLocation,
  ParsedEvent,
  WifiFormData,
  EmailFormData,
  AiAnalysisData,
  AiRiskLevel,
} from "@/types";

const QR_TYPE_LABELS: Record<ResultType, string> = {
  url: "Website URL",
  text: "Plain Text",
  wifi: "Wi-Fi Information",
  email: "Email Address",
  phone: "Phone Number",
  vcard: "Contact / vCard",
  sms: "SMS",
  location: "Location",
  event: "Calendar Event",
  unknown: "Unknown Format",
};

const URL_SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "cutt.ly",
  "rb.gy",
  "shorturl.at",
  "rebrand.ly",
  "tiny.cc",
  "s.id",
  "lnkd.in",
  "v.gd",
  "cli.gs",
  "bl.ink",
]);

const SUSPICIOUS_QUERY_PARAMS = new Set([
  "redirect",
  "redirect_uri",
  "next",
  "return",
  "returnurl",
  "url",
  "dest",
  "destination",
  "token",
  "auth",
  "password",
  "passwd",
  "secret",
  "session",
  "cmd",
  "exec",
]);

const PHISHING_KEYWORDS = [
  "login",
  "signin",
  "verify",
  "verification",
  "account-update",
  "secure-login",
  "wallet-connect",
  "banking",
  "paypal",
  "confirm-identity",
  "unlock-account",
];

/**
 * Returns the canonical display label for a detected QR type
 */
export function getQrTypeLabel(type: ResultType): string {
  return QR_TYPE_LABELS[type] ?? "Unknown Format";
}

/**
 * Escapes characters for standard WiFi QR code format
 */
function escapeWifiField(str: string): string {
  return str.replace(/([\\;,:"])/g, "\\$1");
}

/**
 * Unescapes characters from WiFi QR code format
 */
function unescapeWifiField(str: string): string {
  return str.replace(/\\([\\;,:"])/g, "$1");
}

/**
 * Parses a standard WIFI: string
 * Example: WIFI:T:WPA;S:MyNetwork;P:Secret123;H:false;;
 */
export function parseWifiString(data: string): ParsedWifi | null {
  if (!data.startsWith("WIFI:") && !data.startsWith("wifi:")) {
    return null;
  }

  const content = data.slice(5);
  const result: ParsedWifi = { ssid: "" };

  const regex = /([STPHB]):((?:\\;|[^;])*);/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    const key = match[1];
    const val = unescapeWifiField(match[2]);

    switch (key) {
      case "S":
        result.ssid = val;
        break;
      case "P":
        result.password = val;
        break;
      case "T":
        result.encryption = val.toUpperCase() as "WPA" | "WEP" | "nopass";
        break;
      case "H":
        result.hidden = val.toLowerCase() === "true";
        break;
    }
  }

  if (!result.ssid) {
    return null;
  }

  return result;
}

/**
 * Parses BEGIN:VCARD or MECARD: contact payloads
 */
export function parseVCardString(data: string): ParsedVCard | null {
  const upper = data.toUpperCase();
  if (upper.startsWith("BEGIN:VCARD")) {
    const lines = data.split(/\r?\n/);
    const vcard: ParsedVCard = {};

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;

      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const val = line.slice(colonIdx + 1).trim();
      if (!val) continue;

      if (keyPart === "FN" || keyPart.startsWith("FN;")) {
        vcard.name = val;
      } else if (!vcard.name && (keyPart === "N" || keyPart.startsWith("N;"))) {
        const parts = val.split(";").filter(Boolean);
        if (parts.length > 0) {
          vcard.name = parts.slice(0, 2).reverse().join(" ").trim();
        }
      } else if (keyPart === "ORG" || keyPart.startsWith("ORG;")) {
        vcard.organization = val.replace(/;/g, " ").trim();
      } else if (!vcard.phone && (keyPart === "TEL" || keyPart.startsWith("TEL;"))) {
        vcard.phone = val;
      } else if (!vcard.email && (keyPart === "EMAIL" || keyPart.startsWith("EMAIL;"))) {
        vcard.email = val;
      } else if (!vcard.url && (keyPart === "URL" || keyPart.startsWith("URL;"))) {
        vcard.url = val;
      } else if (!vcard.address && (keyPart === "ADR" || keyPart.startsWith("ADR;"))) {
        vcard.address = val
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
          .join(", ");
      }
    }

    if (vcard.name || vcard.phone || vcard.email || vcard.organization) {
      return vcard;
    }
    return { name: "Contact Card" };
  }

  if (upper.startsWith("MECARD:")) {
    const body = data.slice(7);
    const vcard: ParsedVCard = {};
    const fields = body.split(";");
    for (const field of fields) {
      const idx = field.indexOf(":");
      if (idx === -1) continue;
      const k = field.slice(0, idx).toUpperCase();
      const v = field.slice(idx + 1).trim();
      if (!v) continue;
      if (k === "N") vcard.name = v.replace(/,/g, " ").trim();
      if (k === "ORG") vcard.organization = v;
      if (k === "TEL" && !vcard.phone) vcard.phone = v;
      if (k === "EMAIL" && !vcard.email) vcard.email = v;
      if (k === "URL" && !vcard.url) vcard.url = v;
      if (k === "ADR" && !vcard.address) vcard.address = v;
    }
    if (vcard.name || vcard.phone || vcard.email) {
      return vcard;
    }
  }

  return null;
}

/**
 * Parses BEGIN:VEVENT or BEGIN:VCALENDAR calendar payloads
 */
export function parseEventString(data: string): ParsedEvent | null {
  const upper = data.toUpperCase();
  if (!upper.startsWith("BEGIN:VEVENT") && !upper.startsWith("BEGIN:VCALENDAR")) {
    return null;
  }

  const lines = data.split(/\r?\n/);
  const event: ParsedEvent = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).split(";")[0].toUpperCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "SUMMARY") event.summary = val;
    else if (key === "LOCATION") event.location = val;
    else if (key === "DTSTART") event.start = val;
    else if (key === "DTEND") event.end = val;
    else if (key === "DESCRIPTION") event.description = val;
  }

  return event;
}

/**
 * Parses SMSTO: or sms: payloads
 */
export function parseSmsString(data: string): ParsedSms | null {
  if (/^smsto:/i.test(data)) {
    const rest = data.slice(6);
    const colonIdx = rest.indexOf(":");
    if (colonIdx === -1) {
      const phone = rest.trim();
      return phone ? { phone } : null;
    }
    const phone = rest.slice(0, colonIdx).trim();
    const message = rest.slice(colonIdx + 1).trim() || undefined;
    return phone ? { phone, message } : null;
  }

  if (/^sms:/i.test(data)) {
    const rest = data.slice(4);
    const [phonePart, queryPart] = rest.split("?");
    const phone = phonePart.trim();
    if (!phone) return null;
    const params = new URLSearchParams(queryPart || "");
    const message = params.get("body") || undefined;
    return { phone, message };
  }

  return null;
}

/**
 * Parses geo:lat,lng location payloads
 */
export function parseLocationString(data: string): ParsedLocation | null {
  if (!/^geo:/i.test(data)) return null;
  const rest = data.slice(4);
  const [coordsPart, queryPart] = rest.split("?");
  const coords = coordsPart.split(",");
  if (coords.length < 2) return null;

  const latNum = Number(coords[0]);
  const lngNum = Number(coords[1]);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
  if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return null;

  const params = new URLSearchParams(queryPart || "");
  return {
    latitude: coords[0].trim(),
    longitude: coords[1].trim(),
    query: params.get("q") || undefined,
  };
}

/**
 * Parses mailto: or MATMSG: format
 */
export function parseEmailString(data: string): ParsedEmail | null {
  if (data.toLowerCase().startsWith("mailto:")) {
    const urlStr = data;
    try {
      const url = new URL(urlStr);
      const to = url.pathname || "";
      const subject = url.searchParams.get("subject") || undefined;
      const body = url.searchParams.get("body") || undefined;
      return { to, subject, body };
    } catch {
      const parts = data.slice(7).split("?");
      const to = parts[0];
      const params = new URLSearchParams(parts[1] || "");
      return {
        to,
        subject: params.get("subject") || undefined,
        body: params.get("body") || undefined,
      };
    }
  }

  if (data.startsWith("MATMSG:")) {
    const toMatch = data.match(/TO:([^;]+);/i);
    const subMatch = data.match(/SUB:([^;]*);/i);
    const bodyMatch = data.match(/BODY:([^;]*);;/i) || data.match(/BODY:([^;]*);/i);

    if (toMatch && toMatch[1]) {
      return {
        to: toMatch[1],
        subject: subMatch ? subMatch[1] : undefined,
        body: bodyMatch ? bodyMatch[1] : undefined,
      };
    }
  }

  const rawEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (rawEmailRegex.test(data.trim())) {
    return { to: data.trim() };
  }

  return null;
}

/**
 * Parses tel: or phone number
 */
export function parsePhoneString(data: string): ParsedPhone | null {
  if (data.toLowerCase().startsWith("tel:")) {
    const phone = data.slice(4).trim();
    if (phone.length > 0) {
      return { phone };
    }
  }

  const phoneRegex = /^(\+?\d{1,4}?[-.\s]?(\(?\d{1,4}?\)?)[-.\s]?)?[\d\s.-]{6,15}$/;
  const cleanCandidate = data.trim();
  const digitsOnly = cleanCandidate.replace(/\D/g, "");
  if (digitsOnly.length >= 7 && digitsOnly.length <= 15 && phoneRegex.test(cleanCandidate)) {
    if (cleanCandidate.startsWith("+") || cleanCandidate.includes("-") || cleanCandidate.includes(" ")) {
      return { phone: cleanCandidate };
    }
  }

  return null;
}

/**
 * Checks whether a string contains binary/non-printable control characters or unsupported URI schemes
 */
function isUnknownFormatPayload(trimmed: string): boolean {
  if (!trimmed) return true;
  // Control characters other than tab/newline/CR indicate binary or corrupt data
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(trimmed)) {
    return true;
  }
  // Dangerous or non-HTTP URI schemes (javascript:, data:, file:, ftp:, custom app schemes)
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    // Only treat as unknown if it actually looks like a URI/scheme (e.g. scheme:// or javascript: or data:)
    if (
      /^(javascript|data|vbscript|file|ftp|ftps|intent|market|itms-apps|bitcoin|ethereum):/i.test(trimmed) ||
      /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ) {
      return true;
    }
  }
  // Malformed http(s):// string that fails URL parsing
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      new URL(trimmed);
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * Parses a raw string and detects its semantic type deterministically
 */
export function detectQrType(raw: string): QrParseResult {
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      raw,
      type: "unknown",
      displayType: getQrTypeLabel("unknown"),
    };
  }

  // 1. Wi-Fi
  const wifi = parseWifiString(trimmed);
  if (wifi) {
    return {
      raw,
      type: "wifi",
      displayType: getQrTypeLabel("wifi"),
      parsedWifi: wifi,
    };
  }

  // 2. Contact / vCard
  const vcard = parseVCardString(trimmed);
  if (vcard) {
    return {
      raw,
      type: "vcard",
      displayType: getQrTypeLabel("vcard"),
      parsedVCard: vcard,
    };
  }

  // 3. Calendar Event
  const event = parseEventString(trimmed);
  if (event) {
    return {
      raw,
      type: "event",
      displayType: getQrTypeLabel("event"),
      parsedEvent: event,
    };
  }

  // 4. SMS
  const sms = parseSmsString(trimmed);
  if (sms) {
    return {
      raw,
      type: "sms",
      displayType: getQrTypeLabel("sms"),
      parsedSms: sms,
    };
  }

  // 5. Location (geo:)
  const location = parseLocationString(trimmed);
  if (location) {
    return {
      raw,
      type: "location",
      displayType: getQrTypeLabel("location"),
      parsedLocation: location,
    };
  }

  // 6. Email
  const email = parseEmailString(trimmed);
  if (email) {
    return {
      raw,
      type: "email",
      displayType: getQrTypeLabel("email"),
      parsedEmail: email,
    };
  }

  // 7. Phone
  const phone = parsePhoneString(trimmed);
  if (phone) {
    return {
      raw,
      type: "phone",
      displayType: getQrTypeLabel("phone"),
      parsedPhone: phone,
    };
  }

  // 8. URL (only http:// or https://)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsedUrl = new URL(trimmed);
      if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
        return {
          raw,
          type: "url",
          displayType: getQrTypeLabel("url"),
          url: parsedUrl.href,
        };
      }
    } catch {
      return {
        raw,
        type: "unknown",
        displayType: getQrTypeLabel("unknown"),
      };
    }
  }

  // 9. Unknown binary or unsupported scheme
  if (isUnknownFormatPayload(trimmed)) {
    return {
      raw,
      type: "unknown",
      displayType: getQrTypeLabel("unknown"),
    };
  }

  // 10. Default to Plain Text
  return {
    raw,
    type: "text",
    displayType: getQrTypeLabel("text"),
  };
}

/**
 * Inspects a URL locally for structural and phishing indicators.
 * Note: Advisory heuristics only — never claims 100% safety.
 */
export function inspectUrlHeuristics(rawUrl: string): {
  riskLevel: AiRiskLevel;
  indicators: string[];
  hostname: string;
  protocol: string;
} {
  const indicators: string[] = [];
  let riskScore = 0;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      riskLevel: "UNKNOWN",
      indicators: ["URL format could not be parsed cleanly."],
      hostname: "",
      protocol: "",
    };
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  // 1. Protocol check
  if (protocol === "https:") {
    indicators.push("HTTPS protocol detected (traffic is encrypted, though HTTPS alone does not guarantee trustworthiness).");
  } else if (protocol === "http:") {
    indicators.push("Unencrypted HTTP protocol detected; data transmitted is not encrypted.");
    riskScore += 2;
  } else {
    indicators.push(`Non-web protocol (${protocol}) detected.`);
    riskScore += 3;
  }

  // 2. Embedded credentials (@ trick)
  if (parsed.username || parsed.password || rawUrl.includes("@")) {
    const authority = rawUrl.split("://")[1]?.split("/")[0] || "";
    if (authority.includes("@")) {
      indicators.push("URL contains '@' in the authority section, which can disguise the true destination host.");
      riskScore += 3;
    }
  }

  // 3. IP-address-based URLs (IPv4 or IPv6)
  const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
  const isIpv6 = hostname.startsWith("[") && hostname.endsWith("]");
  const isNumericIp = /^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname);
  if (ipv4Regex.test(hostname) || isIpv6 || isNumericIp) {
    indicators.push("Uses a raw IP address instead of a registered domain name.");
    riskScore += 3;
  }

  // 4. URL shortener detection
  if (URL_SHORTENERS.has(hostname)) {
    indicators.push(`Uses a URL shortener (${hostname}), which hides the final destination.`);
    riskScore += 2;
  }

  // 5. Punycode / IDN homograph or unusual characters
  if (hostname.includes("xn--") || /[^\x20-\x7E]/.test(rawUrl)) {
    indicators.push("Contains Punycode (xn--) or non-ASCII characters that may mimic another domain.");
    riskScore += 3;
  }

  if (rawUrl.includes("\\") || /%00/i.test(rawUrl)) {
    indicators.push("Contains unusual escape sequences or backslashes.");
    riskScore += 3;
  }

  // 6. Suspicious domain structure
  const domainParts = hostname.split(".").filter(Boolean);
  if (domainParts.length >= 4) {
    indicators.push(`Deep subdomain structure detected (${domainParts.length} domain levels).`);
    riskScore += 1;
  }
  const hyphenCount = (hostname.match(/-/g) || []).length;
  if (hyphenCount >= 3) {
    indicators.push("Domain contains multiple hyphens, a pattern sometimes seen in lookalike domains.");
    riskScore += 2;
  }

  // 7. Phishing keyword check in domain/path
  const lowerCombined = `${hostname}${parsed.pathname}`.toLowerCase();
  const matchedKeywords = PHISHING_KEYWORDS.filter((kw) => lowerCombined.includes(kw));
  if (matchedKeywords.length > 0 && riskScore > 0) {
    indicators.push(`Contains sensitive action terms (${matchedKeywords.slice(0, 2).join(", ")}) alongside other risk signals.`);
    riskScore += 1;
  }

  // 8. Suspicious query parameters
  const suspiciousParams: string[] = [];
  parsed.searchParams.forEach((_, key) => {
    if (SUSPICIOUS_QUERY_PARAMS.has(key.toLowerCase())) {
      suspiciousParams.push(key);
    }
  });
  if (suspiciousParams.length > 0) {
    indicators.push(`Contains redirect or credential-related query parameters (${suspiciousParams.slice(0, 3).join(", ")}).`);
    riskScore += 1;
  }

  // 9. Non-standard port
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    indicators.push(`Specifies non-standard port :${parsed.port}.`);
    riskScore += 1;
  }

  if (riskScore === 0) {
    indicators.push("No obvious suspicious domain or parameter patterns detected locally.");
  }

  let riskLevel: AiRiskLevel = "LOW";
  if (riskScore >= 4) {
    riskLevel = "HIGH";
  } else if (riskScore >= 1) {
    riskLevel = "MEDIUM";
  }

  return {
    riskLevel,
    indicators,
    hostname,
    protocol,
  };
}

/**
 * Checks whether the QR content contains sensitive personal data or credentials
 * that must be analyzed locally without being sent to Gemini.
 */
export function isSensitiveQrContent(parsed: QrParseResult): {
  sensitive: boolean;
  reason?: string;
} {
  switch (parsed.type) {
    case "wifi":
      return { sensitive: true, reason: "Contains Wi-Fi network credentials." };
    case "vcard":
      return { sensitive: true, reason: "Contains personal contact details." };
    case "email":
      return { sensitive: true, reason: "Contains personal email address or message." };
    case "phone":
      return { sensitive: true, reason: "Contains a personal phone number." };
    case "sms":
      return { sensitive: true, reason: "Contains SMS recipient and message data." };
    case "location":
      return { sensitive: true, reason: "Contains geographic location coordinates." };
    case "event":
      return { sensitive: true, reason: "Contains calendar event details." };
    case "text": {
      const text = parsed.raw;
      const sensitivePatterns = [
        /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i,
        /\b(?:password|passwd|pwd|api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*\S+/i,
        /\bBearer\s+[A-Za-z0-9\-._~+/]+=*\b/i,
        /\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}\b/,
        /\bAIza[0-9A-Za-z_-]{20,}\b/,
        /\b\d{3}-\d{2}-\d{4}\b/,
      ];
      if (sensitivePatterns.some((re) => re.test(text))) {
        return {
          sensitive: true,
          reason: "Detected potential credentials, tokens, or private identifiers.",
        };
      }
      return { sensitive: false };
    }
    default:
      return { sensitive: false };
  }
}

/**
 * Generates deterministic, privacy-preserving local analysis without contacting Gemini.
 * Used for sensitive content (Wi-Fi, contacts, personal info) and unknown/empty payloads.
 */
export function generateLocalAnalysis(parsed: QrParseResult): AiAnalysisData {
  const typeLabel = getQrTypeLabel(parsed.type);

  switch (parsed.type) {
    case "wifi": {
      const enc = parsed.parsedWifi?.encryption || "Unknown";
      const isOpen = enc.toUpperCase() === "NOPASS";
      const indicators = [
        `Network SSID: ${parsed.parsedWifi?.ssid || "Unknown"}`,
        `Security protocol: ${isOpen ? "None (Open / Unencrypted)" : enc}`,
      ];
      if (parsed.parsedWifi?.hidden) {
        indicators.push("Configured as a hidden SSID network.");
      }
      if (isOpen) {
        indicators.push("Open Wi-Fi networks do not encrypt wireless traffic between your device and the router.");
      }
      return {
        type: typeLabel,
        summary: `This QR code contains Wi-Fi connection information for "${parsed.parsedWifi?.ssid || "a wireless network"}". Credentials are kept strictly on your device.`,
        riskLevel: isOpen ? "MEDIUM" : "LOW",
        indicators,
        recommendation: "Only connect to Wi-Fi networks you recognize and trust.",
        source: "local",
        privacyNote: "Analyzed locally on your device so Wi-Fi credentials are never sent to external AI services.",
      };
    }

    case "vcard": {
      const indicators = [
        parsed.parsedVCard?.name ? `Contact name: ${parsed.parsedVCard.name}` : "Structured contact card detected.",
        parsed.parsedVCard?.phone ? "Includes a phone number." : "No phone number detected.",
        parsed.parsedVCard?.email ? "Includes an email address." : "No email address detected.",
      ];
      if (parsed.parsedVCard?.url) {
        indicators.push("Contains an embedded website URL — verify the domain before opening.");
      }
      return {
        type: typeLabel,
        summary: "This QR code contains structured contact card (vCard/MECARD) details that can be added to an address book.",
        riskLevel: parsed.parsedVCard?.url ? "MEDIUM" : "LOW",
        indicators,
        recommendation: "Verify the contact details and any included links before saving to your device.",
        source: "local",
        privacyNote: "Analyzed locally on your device so personal contact information is not sent to Gemini.",
      };
    }

    case "email":
      return {
        type: typeLabel,
        summary: "This QR code contains an email address or pre-filled email draft.",
        riskLevel: "LOW",
        indicators: [
          `Recipient: ${parsed.parsedEmail?.to || "Specified"}`,
          parsed.parsedEmail?.subject ? "Includes a pre-filled subject line." : "No pre-filled subject line.",
        ],
        recommendation: "Confirm the recipient address and message content before sending an email.",
        source: "local",
        privacyNote: "Analyzed locally on your device to protect personal email data.",
      };

    case "phone":
      return {
        type: typeLabel,
        summary: "This QR code contains a telephone number formatted for dialing.",
        riskLevel: "LOW",
        indicators: [
          `Phone number: ${parsed.parsedPhone?.phone || parsed.raw}`,
          "Triggers a phone call prompt only if you choose to dial.",
        ],
        recommendation: "Verify the phone number and country code before placing a call, especially for unfamiliar premium-rate prefixes.",
        source: "local",
        privacyNote: "Analyzed locally on your device to protect personal phone data.",
      };

    case "sms":
      return {
        type: typeLabel,
        summary: "This QR code contains a pre-addressed SMS text message.",
        riskLevel: "MEDIUM",
        indicators: [
          `Recipient number: ${parsed.parsedSms?.phone || "Unknown"}`,
          parsed.parsedSms?.message ? "Includes a pre-filled SMS message body." : "No pre-filled message body.",
        ],
        recommendation: "Verify the recipient number and pre-filled message before sending any SMS, as automated texts can incur carrier charges.",
        source: "local",
        privacyNote: "Analyzed locally on your device to protect personal messaging data.",
      };

    case "location":
      return {
        type: typeLabel,
        summary: `This QR code contains geographic coordinates (${parsed.parsedLocation?.latitude}, ${parsed.parsedLocation?.longitude}).`,
        riskLevel: "LOW",
        indicators: [
          `Latitude: ${parsed.parsedLocation?.latitude}`,
          `Longitude: ${parsed.parsedLocation?.longitude}`,
        ],
        recommendation: "Verify the coordinates in your preferred maps app before navigating.",
        source: "local",
        privacyNote: "Analyzed locally on your device to keep location data private.",
      };

    case "event":
      return {
        type: typeLabel,
        summary: `This QR code contains a calendar event${parsed.parsedEvent?.summary ? ` ("${parsed.parsedEvent.summary}")` : ""}.`,
        riskLevel: "LOW",
        indicators: [
          parsed.parsedEvent?.summary ? `Event: ${parsed.parsedEvent.summary}` : "Structured iCalendar event detected.",
          parsed.parsedEvent?.location ? `Location: ${parsed.parsedEvent.location}` : "No location specified.",
        ],
        recommendation: "Review event dates, links, and organizer details before adding it to your calendar.",
        source: "local",
        privacyNote: "Analyzed locally on your device to keep calendar details private.",
      };

    case "text":
      return {
        type: typeLabel,
        summary: "This QR code contains plain text that appears to include private credentials, tokens, or sensitive identifiers.",
        riskLevel: "MEDIUM",
        indicators: [
          "Sensitive key/token or private identifier pattern detected locally.",
          "Skipped external AI analysis to protect your privacy.",
        ],
        recommendation: "Treat secret keys, passwords, or private identifiers carefully and avoid sharing them publicly.",
        source: "local",
        privacyNote: "Analyzed locally on your device because sensitive patterns were detected.",
      };

    case "url": {
      const localUrl = inspectUrlHeuristics(parsed.url || parsed.raw);
      return {
        type: typeLabel,
        summary: "This QR code contains a website URL. It directs users to an external website.",
        riskLevel: localUrl.riskLevel,
        indicators: localUrl.indicators,
        recommendation: "Verify the website domain before opening or entering any personal information.",
        source: "local",
      };
    }

    default:
      return {
        type: "Unknown Format",
        summary: "This QR code contains an unrecognized, empty, binary, or non-standard URI format.",
        riskLevel: "UNKNOWN",
        indicators: [
          "Payload does not match a standard web URL, contact, Wi-Fi, or readable text format.",
          /^(javascript|data|vbscript|file):/i.test(parsed.raw.trim())
            ? "Uses a potentially unsafe URI scheme that should not be executed."
            : "Format could not be verified safely.",
        ],
        recommendation: "Do not interact with unknown content unless you trust its source.",
        source: "local",
      };
  }
}

/**
 * Builds standard WiFi QR format string
 */
export function buildWifiQrString(wifi: WifiFormData): string {
  const enc = wifi.encryption === "nopass" ? "nopass" : wifi.encryption;
  let str = `WIFI:T:${enc};S:${escapeWifiField(wifi.ssid)};`;
  if (wifi.encryption !== "nopass" && wifi.password) {
    str += `P:${escapeWifiField(wifi.password)};`;
  }
  if (wifi.hidden) {
    str += "H:true;";
  }
  str += ";";
  return str;
}

/**
 * Builds standard mailto URL string
 */
export function buildEmailQrString(email: EmailFormData): string {
  const params = new URLSearchParams();
  if (email.subject.trim()) params.append("subject", email.subject.trim());
  if (email.body.trim()) params.append("body", email.body.trim());
  const paramStr = params.toString();
  return `mailto:${email.to.trim()}${paramStr ? `?${paramStr}` : ""}`;
}

/**
 * Builds standard tel: URL string
 */
export function buildPhoneQrString(phone: string): string {
  return `tel:${phone.trim()}`;
}

/**
 * Converts hex color to RGB values
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  let cleaned = hex.replace("#", "").trim();
  if (cleaned.length === 3) {
    cleaned = cleaned
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (cleaned.length !== 6) return null;
  const num = parseInt(cleaned, 16);
  if (isNaN(num)) return null;
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Calculates relative luminance according to WCAG 2.1 specs
 */
function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((val) => {
    const s = val / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Calculates contrast ratio between two hex colors (e.g. 21:1 for black on white)
 */
export function calculateContrastRatio(hex1: string, hex2: string): number {
  const rgb1 = hexToRgb(hex1);
  const rgb2 = hexToRgb(hex2);
  if (!rgb1 || !rgb2) return 21;

  const lum1 = getRelativeLuminance(rgb1.r, rgb1.g, rgb1.b);
  const lum2 = getRelativeLuminance(rgb2.r, rgb2.g, rgb2.b);

  const brighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);

  return (brighter + 0.05) / (darker + 0.05);
}
