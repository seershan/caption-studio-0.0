export interface WordItem {
  emphasis?: boolean;
  id?: string;
  text: string;
  start: number;
  end: number;
}

export interface CaptionSegment {
  id?: string;
  text: string;
  start: number;
  end: number;
  words: WordItem[];
}

export interface JobStatus {
  id: string;
  project_id: string;
  job_type: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  message: string | null;
  output_path: string | null;
}
