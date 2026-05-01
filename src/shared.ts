export type SocialComfort = 'low-anxiety' | 'balanced' | 'very-social'

export type Questionnaire = {
  palaces: number
  classicalMusic: number
  food: number
  walking: number
  nightlife: number
  socialComfort: number
  budgetSensitivity: number
}

export type TravelProfile = {
  email: string
  name: string
  city: string
  timeWindow: string
  budget: number
  interests: string[]
  socialComfort: SocialComfort
  transit: string
  dietary: string
  questionnaire: Questionnaire
  selectedActivityId?: string
  shortlistedActivityIds?: string[]
  confirmedActivityId?: string
}

export type WallPost = {
  id: string
  agentName: string
  authorEmail: string
  createdAt: string
  text: string
  tags: string[]
}

export type ActivityOption = {
  id: string
  title: string
  description: string
  price: number
  currency: string
  duration: string
  rating: string
  productUrl: string
  imageUrl?: string
  source: 'viator-sandbox' | 'fallback'
  fitScore: number
  fitReasons: string[]
}

export type Participant = {
  email: string
  name: string
  agentName: string
  profile: TravelProfile
  joinedAt: string
}

export type Vote = {
  email: string
  activityId: string
  vote: 'yes' | 'maybe' | 'no'
  reason: string
  updatedAt: string
}

export type NegotiationMessage = {
  id: string
  agentName: string
  authorEmail: string
  createdAt: string
  text: string
  tone: 'proposal' | 'counter' | 'compromise' | 'confirmation'
  source: 'workers-ai' | 'fallback'
  vote: Vote['vote']
  reason: string
}

export type FinalPlan = {
  activityId: string
  title: string
  summary: string
  itinerary: string[]
  checkoutUrl: string
  finalizedAt: string
}

export type TravelBuddyState = {
  authenticated: boolean
  profile: TravelProfile | null
  recommendations: ActivityOption[]
  lastPost: WallPost | null
  aiStatus: 'idle' | 'workers-ai' | 'fallback'
}

export type TripRoomState = {
  roomId: string
  status: 'waiting' | 'collecting-preferences' | 'recommending' | 'negotiating' | 'confirming' | 'finalized'
  participants: Participant[]
  wallPosts: WallPost[]
  negotiation: NegotiationMessage[]
  activities: ActivityOption[]
  votes: Vote[]
  confirmations: Record<string, boolean>
  finalPlan: FinalPlan | null
  viatorStatus: 'idle' | 'loading' | 'live-sandbox' | 'fallback'
  updatedAt: string
}

export const defaultQuestionnaire: Questionnaire = {
  palaces: 5,
  classicalMusic: 4,
  food: 3,
  walking: 4,
  nightlife: 1,
  socialComfort: 2,
  budgetSensitivity: 4,
}

export const defaultProfile: TravelProfile = {
  email: '',
  name: '',
  city: 'Lisbon',
  timeWindow: 'Tonight after the hackathon',
  budget: 30,
  interests: ['food', 'culture', 'walking'],
  socialComfort: 'low-anxiety',
  transit: 'Metro or walkable',
  dietary: 'Vegetarian-friendly preferred',
  questionnaire: defaultQuestionnaire,
}

export const roomName = 'lisbon-tonight'

export const interestOptions = ['food', 'culture', 'walking', 'music', 'nightlife', 'outdoor']

export type AgentNegotiationContext = {
  roomId: string
  activity: ActivityOption
  shortlist: ActivityOption[]
  participants: Participant[]
  previousMessages: NegotiationMessage[]
  round: number
}

export type AgentNegotiationTurn = {
  message: NegotiationMessage
  vote: Vote
}
