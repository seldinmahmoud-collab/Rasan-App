import type { DocumentPickerAsset } from 'expo-document-picker';
import type { CountryCode } from './types';
import { requireSupabase } from '../lib/supabase';

export type SellerApplicationStatus = 'pending' | 'approved' | 'rejected';
export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'verified';

export type SellerApplication = {
  id: string;
  seller_id: string;
  legal_name: string;
  business_name: string;
  phone_number: string;
  country_code: CountryCode;
  registration_number: string;
  status: SellerApplicationStatus;
  submitted_at: string;
  decision_reason: string;
};

export type AgreementVersion = {
  id: string;
  version: string;
  content: string;
  content_sha256: string;
  status: 'draft' | 'published' | 'retired';
};

export type AgreementSignature = {
  agreement_version_id: string;
  agreement_sha256: string;
  signer_name: string;
  signed_at: string;
};

export type SellerDocument = {
  id: string;
  seller_id: string;
  document_type: string;
  file_name: string;
  object_path: string;
  status: ReviewStatus;
  submitted_at: string;
  review_note: string;
};

export type HorseSubmission = {
  id: string;
  seller_id: string;
  country_code: CountryCode;
  horse_data: Record<string, unknown>;
  status: ReviewStatus;
  submitted_at: string;
  review_note: string;
};

export type AuditLog = {
  id: number;
  actor_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function requiredString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`The ${key} field was missing or invalid.`);
  return value;
}

function countryCode(value: unknown): CountryCode {
  if (value === 'AE' || value === 'SA' || value === 'QA' || value === 'BH' || value === 'KW' || value === 'OM') {
    return value;
  }
  throw new Error('The country code in the response was invalid.');
}

function parseApplication(value: unknown): SellerApplication {
  if (!isRecord(value)) throw new Error('The seller application response was invalid.');
  const status = requiredString(value, 'status');
  if (status !== 'pending' && status !== 'approved' && status !== 'rejected') {
    throw new Error('The seller application status was invalid.');
  }
  return {
    id: requiredString(value, 'id'),
    seller_id: requiredString(value, 'seller_id'),
    legal_name: requiredString(value, 'legal_name'),
    business_name: requiredString(value, 'business_name'),
    phone_number: requiredString(value, 'phone_number'),
    country_code: countryCode(value.country_code),
    registration_number: requiredString(value, 'registration_number'),
    status,
    submitted_at: requiredString(value, 'submitted_at'),
    decision_reason: requiredString(value, 'decision_reason'),
  };
}

function parseAgreement(value: unknown): AgreementVersion {
  if (!isRecord(value)) throw new Error('The supplier agreement response was invalid.');
  const status = requiredString(value, 'status');
  if (status !== 'draft' && status !== 'published' && status !== 'retired') {
    throw new Error('The supplier agreement status was invalid.');
  }
  return {
    id: requiredString(value, 'id'),
    version: requiredString(value, 'version'),
    content: requiredString(value, 'content'),
    content_sha256: requiredString(value, 'content_sha256'),
    status,
  };
}

function parseDocument(value: unknown): SellerDocument {
  if (!isRecord(value)) throw new Error('The seller document response was invalid.');
  const status = requiredString(value, 'status');
  if (status !== 'pending' && status !== 'approved' && status !== 'rejected') {
    throw new Error('The seller document status was invalid.');
  }
  return {
    id: requiredString(value, 'id'),
    seller_id: requiredString(value, 'seller_id'),
    document_type: requiredString(value, 'document_type'),
    file_name: requiredString(value, 'file_name'),
    object_path: requiredString(value, 'object_path'),
    status,
    submitted_at: requiredString(value, 'submitted_at'),
    review_note: requiredString(value, 'review_note'),
  };
}

function parseHorseSubmission(value: unknown): HorseSubmission {
  if (!isRecord(value) || !isRecord(value.horse_data)) {
    throw new Error('The horse submission response was invalid.');
  }
  const status = requiredString(value, 'status');
  if (status !== 'pending' && status !== 'verified' && status !== 'rejected') {
    throw new Error('The horse submission status was invalid.');
  }
  return {
    id: requiredString(value, 'id'),
    seller_id: requiredString(value, 'seller_id'),
    country_code: countryCode(value.country_code),
    horse_data: value.horse_data,
    status,
    submitted_at: requiredString(value, 'submitted_at'),
    review_note: requiredString(value, 'review_note'),
  };
}

function parseAuditLog(value: unknown): AuditLog {
  if (!isRecord(value)) throw new Error('The audit log response was invalid.');
  const id = value.id;
  if (typeof id !== 'number') throw new Error('The audit log ID was invalid.');
  return {
    id,
    actor_id: requiredString(value, 'actor_id'),
    action: requiredString(value, 'action'),
    entity_type: requiredString(value, 'entity_type'),
    entity_id: typeof value.entity_id === 'string' ? value.entity_id : null,
    created_at: requiredString(value, 'created_at'),
  };
}

export async function listMySellerApplications(userId: string): Promise<SellerApplication[]> {
  const { data, error } = await requireSupabase()
    .from('seller_applications')
    .select('id, seller_id, legal_name, business_name, phone_number, country_code, registration_number, status, submitted_at, decision_reason')
    .eq('seller_id', userId)
    .order('submitted_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(parseApplication);
}

export async function getPublishedSupplierAgreement(): Promise<AgreementVersion | null> {
  const { data, error } = await requireSupabase()
    .from('supplier_agreement_versions')
    .select('id, version, content, content_sha256, status')
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw error;
  return data ? parseAgreement(data) : null;
}

export async function submitSellerApplication(input: {
  legalName: string;
  businessName: string;
  phoneNumber: string;
  countryCode: CountryCode;
  registrationNumber: string;
}): Promise<string> {
  const { data, error } = await requireSupabase().rpc('submit_seller_application', {
    p_legal_name: input.legalName,
    p_business_name: input.businessName,
    p_phone_number: input.phoneNumber,
    p_country_code: input.countryCode,
    p_registration_number: input.registrationNumber,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('The seller application was submitted without an ID.');
  return data;
}

export async function signSupplierAgreement(input: {
  applicationId: string;
  agreementVersionId: string;
  signerName: string;
}): Promise<void> {
  const { error } = await requireSupabase().rpc('sign_supplier_agreement', {
    p_application_id: input.applicationId,
    p_agreement_version_id: input.agreementVersionId,
    p_signer_name: input.signerName,
    p_confirmed: true,
  });
  if (error) throw error;
}

export async function getApplicationSignature(applicationId: string): Promise<AgreementSignature | null> {
  const { data, error } = await requireSupabase()
    .from('seller_agreement_signatures')
    .select('agreement_version_id, agreement_sha256, signer_name, signed_at')
    .eq('application_id', applicationId)
    .order('signed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!isRecord(data)) throw new Error('The agreement signature response was invalid.');
  return {
    agreement_version_id: requiredString(data, 'agreement_version_id'),
    agreement_sha256: requiredString(data, 'agreement_sha256'),
    signer_name: requiredString(data, 'signer_name'),
    signed_at: requiredString(data, 'signed_at'),
  };
}

export async function listMySellerDocuments(userId: string): Promise<SellerDocument[]> {
  const { data, error } = await requireSupabase()
    .from('seller_documents')
    .select('id, seller_id, document_type, file_name, object_path, status, submitted_at, review_note')
    .eq('seller_id', userId)
    .order('submitted_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(parseDocument);
}

export async function listMyHorseSubmissions(userId: string): Promise<HorseSubmission[]> {
  const { data, error } = await requireSupabase()
    .from('seller_horse_submissions')
    .select('id, seller_id, country_code, horse_data, status, submitted_at, review_note')
    .eq('seller_id', userId)
    .order('submitted_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(parseHorseSubmission);
}

export async function submitSellerHorse(input: {
  countryCode: CountryCode;
  horseData: Record<string, unknown>;
}): Promise<string> {
  const { data, error } = await requireSupabase().rpc('submit_seller_horse', {
    p_country_code: input.countryCode,
    p_horse_data: input.horseData,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('The horse submission was submitted without an ID.');
  return data;
}

function cleanFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'seller-document';
}

function getDocumentContentType(asset: DocumentPickerAsset, fileName: string): string {
  const contentType = asset.mimeType?.toLowerCase();
  const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  if (contentType) {
    if (allowedTypes.includes(contentType)) return contentType;
    throw new Error('Choose a PDF, JPEG, PNG, or WebP document.');
  }

  const extension = fileName.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  throw new Error('Choose a PDF, JPEG, PNG, or WebP document.');
}

export async function uploadSellerDocument(
  userId: string,
  documentType: string,
  asset: DocumentPickerAsset,
): Promise<void> {
  if (asset.size !== undefined && asset.size > 20 * 1024 * 1024) {
    throw new Error('Choose a document smaller than 20 MB.');
  }
  const client = requireSupabase();
  const fileName = cleanFileName(asset.name);
  const contentType = getDocumentContentType(asset, fileName);
  const objectPath = `${userId}/${Date.now()}-${Math.random().toString(16).slice(2, 10)}/${fileName}`;
  let body: Blob;
  if (asset.file instanceof Blob) {
    body = asset.file;
  } else {
    const response = await fetch(asset.uri);
    if (!response.ok) throw new Error('The selected document could not be read from this device.');
    body = await response.blob();
  }
  if (body.size === 0) throw new Error('The selected document is empty.');
  if (body.size > 20 * 1024 * 1024) throw new Error('Choose a document smaller than 20 MB.');

  const { error: uploadError } = await client.storage
    .from('seller-documents')
    .upload(objectPath, body, {
      contentType,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { error: recordError } = await client.rpc('submit_seller_document', {
    p_document_type: documentType,
    p_file_name: fileName,
    p_object_path: objectPath,
  });
  if (recordError) {
    const { error: cleanupError } = await client.storage
      .from('seller-documents')
      .remove([objectPath]);
    if (cleanupError) {
      throw new Error(`Document record failed (${recordError.message}) and uploaded-file cleanup failed (${cleanupError.message}).`);
    }
    throw recordError;
  }
}

export async function listPendingSellerApplications(): Promise<SellerApplication[]> {
  const { data, error } = await requireSupabase()
    .from('seller_applications')
    .select('id, seller_id, legal_name, business_name, phone_number, country_code, registration_number, status, submitted_at, decision_reason')
    .eq('status', 'pending')
    .order('submitted_at');
  if (error) throw error;
  return (data ?? []).map(parseApplication);
}

export async function listPendingSellerDocuments(): Promise<SellerDocument[]> {
  const { data, error } = await requireSupabase()
    .from('seller_documents')
    .select('id, seller_id, document_type, file_name, object_path, status, submitted_at, review_note')
    .eq('status', 'pending')
    .order('submitted_at');
  if (error) throw error;
  return (data ?? []).map(parseDocument);
}

export async function listPendingHorseSubmissions(): Promise<HorseSubmission[]> {
  const { data, error } = await requireSupabase()
    .from('seller_horse_submissions')
    .select('id, seller_id, country_code, horse_data, status, submitted_at, review_note')
    .eq('status', 'pending')
    .order('submitted_at');
  if (error) throw error;
  return (data ?? []).map(parseHorseSubmission);
}

export async function listAgreementVersions(): Promise<AgreementVersion[]> {
  const { data, error } = await requireSupabase()
    .from('supplier_agreement_versions')
    .select('id, version, content, content_sha256, status')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(parseAgreement);
}

export async function createSupplierAgreementVersion(version: string, content: string): Promise<void> {
  const { error } = await requireSupabase().rpc('create_supplier_agreement_version', {
    p_version: version,
    p_content: content,
  });
  if (error) throw error;
}

export async function reviewSupplierAgreementVersion(versionId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('review_supplier_agreement_version', {
    p_version_id: versionId,
  });
  if (error) throw error;
}

export async function reviewSellerApplication(
  applicationId: string,
  decision: 'approved' | 'rejected',
  reason: string,
): Promise<void> {
  const { error } = await requireSupabase().rpc('review_seller_application', {
    p_application_id: applicationId,
    p_decision: decision,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function reviewSellerDocument(
  documentId: string,
  decision: 'approved' | 'rejected',
  note: string,
): Promise<void> {
  const { error } = await requireSupabase().rpc('review_seller_document', {
    p_document_id: documentId,
    p_decision: decision,
    p_note: note,
  });
  if (error) throw error;
}

export async function reviewHorseSubmission(
  submissionId: string,
  decision: 'verified' | 'rejected',
  note: string,
): Promise<string | null> {
  const { data, error } = await requireSupabase().rpc('review_seller_horse_submission', {
    p_submission_id: submissionId,
    p_decision: decision,
    p_note: note,
  });
  if (error) throw error;
  return typeof data === 'string' ? data : null;
}

export async function getSellerDocumentUrl(objectPath: string): Promise<string> {
  const { data, error } = await requireSupabase()
    .storage
    .from('seller-documents')
    .createSignedUrl(objectPath, 120);
  if (error) throw error;
  return data.signedUrl;
}

export async function listRecentAdminAuditLogs(): Promise<AuditLog[]> {
  const { data, error } = await requireSupabase()
    .from('admin_audit_logs')
    .select('id, actor_id, action, entity_type, entity_id, created_at')
    .order('created_at', { ascending: false })
    .limit(25);
  if (error) throw error;
  return (data ?? []).map(parseAuditLog);
}
