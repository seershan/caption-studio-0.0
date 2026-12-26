export interface Project {
  id: string;
  name: string;
  original_filename: string | null;
  video_path: string | null;
  video_url: string | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  file_size: number | null;
  aspect_ratio: string | null;
  language: string | null;
  status: string;
  created_at: string;
}