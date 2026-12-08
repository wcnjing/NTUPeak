import type {
  AppStatus, DocumentType, OCCUPATIONS, PURPOSES, QualityMetrics, ScanResponse, ScanSessionReport, ScannerSettingsResponse, Side,
} from '@ntupeak/shared';
import type { StepId } from '../apply/steps.ts';

export class ApiError extends Error {
  constructor(public status: number, public body: { error: string; missing?: string[] }) {
    super(body.error);
    this.name = 'ApiError';
  }
}

export interface Details {
  address: string;
  occupation: (typeof OCCUPATIONS)[number];
  purpose: (typeof PURPOSES)[number];
}

/** Every server call the customer app makes. Methods after `create` use the stored id/token. */
export interface ApplyApi {
  requestOtp(phone: string): Promise<{ devCode: string }>;
  create(phone: string, otp: string): Promise<{ id: string; reference: string; token: string }>;
  consent(): Promise<void>;
  setDocumentType(t: DocumentType): Promise<void>;
  scan(side: Side, image: Blob, quality: QualityMetrics): Promise<ScanResponse>;
  confirmSide(side: Side): Promise<void>;
  selfie(image: Blob): Promise<void>;
  saveDetails(d: Details): Promise<void>;
  stepEntered(step: StepId): Promise<void>;
  submit(): Promise<{ status: AppStatus; customerMessageKey: string }>;
  status(reference: string): Promise<{ status: AppStatus; customerMessageKey: string; updatedAt: string }>;
  scannerSettings(): Promise<ScannerSettingsResponse>;
  reportScanSession(r: ScanSessionReport, opts?: { keepalive?: boolean }): Promise<void>;
}
