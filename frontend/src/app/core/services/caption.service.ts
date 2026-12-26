import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, interval, switchMap, takeWhile } from 'rxjs';
import { ApiService } from './api.service';
import { CaptionSegment, JobStatus } from '../models/caption.model';

@Injectable({ providedIn: 'root' })
export class CaptionService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  startTranscription(
    projectId: string,
    language: string | null = null,
    modelSize = 'small',
    maxWordsPerCaption = 6
  ): Observable<JobStatus> {
    return this.http.post<JobStatus>(`${this.api.baseUrl}/transcribe/${projectId}`, {
      language,
      model_size: modelSize,
      max_words_per_caption: maxWordsPerCaption,
    });
  }

  pollJob(jobId: string): Observable<JobStatus> {
    return interval(1200).pipe(
      switchMap(() => this.http.get<JobStatus>(`${this.api.baseUrl}/jobs/${jobId}`)),
      takeWhile((job) => job.status === 'queued' || job.status === 'processing', true)
    );
  }

  getCaptions(projectId: string): Observable<CaptionSegment[]> {
    return this.http.get<CaptionSegment[]>(`${this.api.baseUrl}/captions/${projectId}`);
  }

  updateCaptions(
    projectId: string,
    captions: CaptionSegment[]
  ): Observable<CaptionSegment[]> {
    return this.http.put<CaptionSegment[]>(
      `${this.api.baseUrl}/captions/${projectId}`,
      captions
    );
  }
}