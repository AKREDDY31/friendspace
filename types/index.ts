export type Profile = {
  id: string;
  public_id?: string | null;
  name: string;
  age: number;
  gender: string;
  bio: string | null;
  avatar_url: string | null;
  last_seen: string;
  looking_for?: string | null;
  city?: string | null;
  interests?: string[] | null;
};
