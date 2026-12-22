export type FormatCategory =
  | "document"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "other";

export interface FormatInfo {
  category: FormatCategory;
  name: string;
  mime: string;
  ext: string;
}

export interface CategoryItem {
  id: FormatCategory;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  formats: string[];
}

export interface PopularConversion {
  id: string;
  source: string;
  target: string;
  label: string;
  category: FormatCategory;
}

export interface SpecialTool {
  id: string;
  title: string;
  description: string;
  category: string;
  multiple: boolean;
  accepted: string[];
  output: string;
  icon: string;
}

export interface SmartPreset {
  id: "high_quality" | "balanced" | "small_size";
  label: string;
  description: string;
}

export interface VideoResolution {
  id: string;
  label: string;
  width: number | null;
  height: number | null;
}

export interface CapabilitiesResponse {
  formats: Record<string, FormatInfo>;
  matrix: Record<string, string[]>;
  categories: CategoryItem[];
  popular: PopularConversion[];
  tools: SpecialTool[];
  presets: SmartPreset[];
  limitations: Record<string, string>;
  offline_pairs: Array<{ source: string; target: string }>;
  video_resolutions: VideoResolution[];
  aspect_ratios: string[];
}

export interface UploadedFile {
  id: string;
  original_filename: string;
  detected_format: string;
  mime_type: string;
  category: FormatCategory;
  size_bytes: number;
  detection_method?: string;
  warning?: string | null;
  compatible_targets: string[];
  preview_url: string;
  download_url: string;
  created_at: string;
  expires_at: string;
  localUri?: string;
}

export type JobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export interface ConversionJob {
  id: string;
  batch_id?: string | null;
  operation: string;
  source_file_id?: string | null;
  source_filename: string;
  source_format: string;
  target_format: string;
  output_file_id?: string | null;
  output_filename?: string | null;
  output_size_bytes?: number | null;
  preset?: string | null;
  status: JobStatus;
  progress: number;
  message?: string | null;
  eta_seconds?: number | null;
  error_message?: string | null;
  limitation_notice?: string | null;
  preview_url?: string | null;
  download_url?: string | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface BatchResponse {
  id: string;
  label?: string | null;
  status: string;
  total_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  jobs: ConversionJob[];
  created_at: string;
}

export interface EstimateResponse {
  source_size_bytes: number;
  estimated_output_bytes: number | null;
  limitation_notice?: string | null;
  supported: boolean;
}

export interface FavoriteItem {
  favorite_key: string;
  label: string;
  category: string;
  source_format?: string | null;
  target_format?: string | null;
  created_at?: string;
}

export interface UserProfile {
  id: string;
  email?: string | null;
  is_guest: boolean;
  provider: string;
  role: string;
}

export interface PickedLocalFile {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
  webFile?: File;
}
