export type RequestUserRole = 'viewer' | 'editor';

export type RequestUser = {
  id: string;
  role: RequestUserRole;
  email?: string;
  displayName?: string;
};

