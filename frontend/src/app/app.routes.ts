import { Routes } from '@angular/router';
import { UploadComponent } from './features/upload/upload.component';
import { ProjectsComponent } from './features/projects/projects.component';
import { EditorComponent } from './features/editor/editor.component';
import { AuthComponent } from './features/auth/auth.component';

export const routes: Routes = [
  { path: '', component: UploadComponent },
  { path: 'projects', component: ProjectsComponent },
  { path: 'editor/:id', component: EditorComponent },
  { path: 'auth', component: AuthComponent },
];