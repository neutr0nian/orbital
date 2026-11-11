export type CallParticipant = {
  id: string;
  name: string;
  image: string | null;
  email?: string;
  state: "invited" | "connecting" | "joined" | "left" | "declined" | "missed";
};
export type VoiceCall = {
  id: string;
  title: string;
  createdBy: string;
  conversationId: string | null;
  status: "scheduled" | "ringing" | "active" | "ended" | "cancelled";
  startsAt: string | null;
  durationMinutes: number;
  endedAt: string | null;
  createdAt: string;
  revision: number;
  participants: CallParticipant[];
};
export type CallsList = {
  items: VoiceCall[];
  configured: boolean;
  userId: string;
};
