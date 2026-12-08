export type Papel = 'organizer' | 'participant';

export interface Usuario {
  id: string;
  name: string;
  email: string;
  role: Papel;
}
