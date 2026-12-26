import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { Project } from '../models/project.model';

@Injectable({ providedIn: 'root' })
export class VideoService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  uploadVideo(file: File, projectId?: string): Observable<HttpEvent<Project>> {
    const formData = new FormData();
    formData.append('file', file);
    if (projectId) {
      formData.append('project_id', projectId);
    }

    return this.http.post<Project>(`${this.api.baseUrl}/upload`, formData, {
      reportProgress: true,
      observe: 'events',
    });
  }

  listProjects(): Observable<Project[]> {
    return this.http.get<Project[]>(`${this.api.baseUrl}/projects`);
  }

  getProject(projectId: string): Observable<Project> {
    return this.http.get<Project>(`${this.api.baseUrl}/video/${projectId}`);
  }

  renameProject(projectId: string, name: string): Observable<Project> {
    return this.http.patch<Project>(`${this.api.baseUrl}/projects/${projectId}`, {
      name,
    });
  }

  deleteProject(projectId: string): Observable<{ status: string; id: string }> {
    return this.http.delete<{ status: string; id: string }>(
      `${this.api.baseUrl}/projects/${projectId}`
    );
  }
}