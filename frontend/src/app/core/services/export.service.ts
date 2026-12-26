import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, interval, switchMap, takeWhile } from 'rxjs';
import { ApiService } from './api.service';
import { JobStatus } from '../models/caption.model';
import { CaptionStyle } from '../models/style.model';

export type ExportResolution = '720p' | '1080p' | '1440p' | '4k';
export type ExportAspectRatio = 'original' | '16:9' | '9:16' | '1:1';
export type SubtitleFormat = 'srt' | 'vtt';

@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  startRender(
    projectId: string,
    resolution: ExportResolution,
    aspectRatio: ExportAspectRatio,
    style: CaptionStyle
  ): Observable<JobStatus> {
    return this.http.post<JobStatus>(`${this.api.baseUrl}/render/${projectId}`, {
      resolution,
      aspect_ratio: aspectRatio,
      style,
    });
  }

  pollRender(jobId: string): Observable<JobStatus> {
    return interval(1000).pipe(
      switchMap(() => this.http.get<JobStatus>(`${this.api.baseUrl}/render/${jobId}`)),
      takeWhile((job) => job.status === 'queued' || job.status === 'processing', true)
    );
  }

  cancelRender(jobId: string): Observable<{ status: string; id: string }> {
    return this.http.post<{ status: string; id: string }>(
      `${this.api.baseUrl}/render/${jobId}/cancel`,
      {}
    );
  }

  getDownloadUrl(jobId: string): string {
    return `${this.api.baseUrl}/download/${jobId}`;
  }

  getSubtitleUrl(projectId: string, format: SubtitleFormat): string {
    return `${this.api.baseUrl}/export/${projectId}/${format}`;
  }
}