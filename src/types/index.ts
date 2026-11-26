export type ResultType =
  | "url"
  | "wifi"
  | "email"
  | "phone"
  | "vcard"
  | "sms"
  | "location"
  | "event"
  | "text"
  | "unknown";

export interface ParsedWifi {
  ssid: string;
  password?: string;
  encryption?: "WPA" | "WEP" | "nopass" | string;
  hidden?: boolean;
}

export interface ParsedEmail {
  to: string;
  subject?: string;
  body?: string;
}

export interface ParsedPhone {
  phone: string;
}

export interface ParsedVCard {
  name?: string;
  organization?: string;
  phone?: string;
  email?: string;
  url?: string;
  address?: string;
}

export interface ParsedSms {
  phone: string;
  message?: string;
}

export interface ParsedLocation {
  latitude: string;
  longitude: string;
  query?: string;
}

export interface ParsedEvent {
  summary?: string;
  location?: string;
  start?: string;
  end?: string;
  description?: string;
}

export interface QrParseResult {
  raw: string;
  type: ResultType;
  displayType?: string;
  parsedWifi?: ParsedWifi;
  parsedEmail?: ParsedEmail;
  parsedPhone?: ParsedPhone;
  parsedVCard?: ParsedVCard;
  parsedSms?: ParsedSms;
  parsedLocation?: ParsedLocation;
  parsedEvent?: ParsedEvent;
  url?: string;
}

export type AiRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";

export type AiAnalysisStatus =
  | "waiting"
  | "detected"
  | "analyzing"
  | "completed"
  | "unavailable"
  | "disabled";

export type AiAnalysisSource = "gemini" | "local";

export interface AiAnalysisData {
  type: string;
  summary: string;
  riskLevel: AiRiskLevel;
  indicators: string[];
  recommendation: string;
  highlights?: string[];
  source?: AiAnalysisSource;
  privacyNote?: string;
}

export interface AiAnalyzeApiResponse {
  success: boolean;
  analysis?: AiAnalysisData;
  error?: string;
  code?: string;
}

export interface ScanHistoryItem {
  id: string;
  text: string;
  type: ResultType;
  timestamp: number;
}

export type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

export type GeneratorType = "text" | "wifi" | "email" | "phone";

export interface WifiFormData {
  ssid: string;
  password: string;
  encryption: "WPA" | "WEP" | "nopass";
  hidden: boolean;
}

export interface EmailFormData {
  to: string;
  subject: string;
  body: string;
}

export interface PhoneFormData {
  phone: string;
}

export interface GeneratorSettings {
  type: GeneratorType;
  text: string;
  wifi: WifiFormData;
  email: EmailFormData;
  phone: PhoneFormData;
  size: number;
  fgColor: string;
  bgColor: string;
  errorCorrectionLevel: ErrorCorrectionLevel;
}
