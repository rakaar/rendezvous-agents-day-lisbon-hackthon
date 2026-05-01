import { Agent, callable, getAgentByName, routeAgentRequest } from 'agents'
import {
  type AgentNegotiationContext,
  type AgentNegotiationTurn,
  defaultQuestionnaire,
  defaultProfile,
  type ActivityOption,
  type FinalPlan,
  type NegotiationMessage,
  type Participant,
  type TravelBuddyState,
  type TravelProfile,
  type TripRoomState,
  type Vote,
  type WallPost,
} from './shared'

export interface Env {
  TravelBuddyAgent: DurableObjectNamespace<TravelBuddyAgent>
  TripRoomAgent: DurableObjectNamespace<TripRoomAgent>
  ASSETS: Fetcher
  AI?: Ai
  VIATOR_API_KEY?: string
  VIATOR_BASE_URL?: string
}

const fallbackActivities: ActivityOption[] = [
  {
    id: 'fallback-food-tour',
    title: 'Lisbon Street Food Mini Tour',
    description: 'Small-group tasting route through Baixa and Mouraria with a public meeting point.',
    price: 28,
    currency: 'EUR',
    duration: '2h',
    rating: '4.8',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 92,
    fitReasons: ['under budget', 'food', 'culture', 'public route'],
  },
  {
    id: 'fallback-sunset-walk',
    title: 'Sunset Viewpoints Walk',
    description: 'Budget-friendly route across two viewpoints with easy metro access.',
    price: 22,
    currency: 'EUR',
    duration: '90m',
    rating: '4.6',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 84,
    fitReasons: ['under budget', 'walking', 'low-pressure'],
  },
  {
    id: 'fallback-fado',
    title: 'Fado Night Walking Experience',
    description: 'Music-focused walk ending near Alfama. Good for higher-social travellers.',
    price: 30,
    currency: 'EUR',
    duration: '2h',
    rating: '4.7',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 76,
    fitReasons: ['music', 'culture', 'public venue'],
  },
  {
    id: 'fallback-sintra',
    title: 'Sintra Palaces Shared Afternoon',
    description: 'Culture-heavy palace route with public pickup points and a fixed return window.',
    price: 35,
    currency: 'EUR',
    duration: '4h',
    rating: '4.7',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 74,
    fitReasons: ['palaces', 'culture', 'public provider'],
  },
  {
    id: 'fallback-riverside',
    title: 'Riverside History and Snack Walk',
    description: 'Easy social walk near the river with an optional pastry stop and clear split point.',
    price: 18,
    currency: 'EUR',
    duration: '2h',
    rating: '4.5',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 72,
    fitReasons: ['under budget', 'walking', 'food'],
  },
  {
    id: 'fallback-music-culture',
    title: 'Alfama Music and Culture Route',
    description: 'Public cultural route through Alfama with optional music stop for social travellers.',
    price: 26,
    currency: 'EUR',
    duration: '2h 30m',
    rating: '4.6',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 70,
    fitReasons: ['music', 'culture', 'walking'],
  },
]

const seedProfiles: TravelProfile[] = [
  {
    ...defaultProfile,
    email: 'raghav@example.com',
    name: 'Raghav',
    budget: 30,
    interests: ['food', 'culture', 'walking'],
    socialComfort: 'low-anxiety',
    questionnaire: {
      ...defaultQuestionnaire,
      palaces: 5,
      classicalMusic: 4,
      food: 3,
      walking: 4,
      nightlife: 1,
      socialComfort: 2,
    },
  },
  {
    ...defaultProfile,
    email: 'alice@example.com',
    name: 'Alice',
    budget: 35,
    interests: ['food', 'culture'],
    socialComfort: 'balanced',
    dietary: 'No restrictions',
    questionnaire: {
      ...defaultQuestionnaire,
      palaces: 3,
      classicalMusic: 2,
      food: 5,
      walking: 3,
      nightlife: 2,
      socialComfort: 3,
    },
  },
  {
    ...defaultProfile,
    email: 'maya@example.com',
    name: 'Maya',
    budget: 25,
    interests: ['outdoor', 'walking'],
    socialComfort: 'low-anxiety',
    dietary: 'Vegetarian',
    questionnaire: {
      ...defaultQuestionnaire,
      palaces: 2,
      classicalMusic: 1,
      food: 3,
      walking: 5,
      nightlife: 0,
      socialComfort: 1,
      budgetSensitivity: 5,
    },
  },
  {
    ...defaultProfile,
    email: 'bob@example.com',
    name: 'Bob',
    budget: 40,
    interests: ['music', 'nightlife'],
    socialComfort: 'very-social',
    transit: 'Metro or rideshare',
    dietary: 'No restrictions',
    questionnaire: {
      ...defaultQuestionnaire,
      palaces: 1,
      classicalMusic: 3,
      food: 2,
      walking: 2,
      nightlife: 5,
      socialComfort: 5,
      budgetSensitivity: 2,
    },
  },
]

const demoUsers = new Map(seedProfiles.map((profile) => [profile.email, { password: 'demo123', profile }]))
let workersAiUnavailableInThisRuntime = false

export class TravelBuddyAgent extends Agent<Env, TravelBuddyState> {
  initialState: TravelBuddyState = {
    authenticated: false,
    profile: null,
    recommendations: [],
    lastPost: null,
    aiStatus: 'idle',
  }

  @callable()
  login(email: string, password: string) {
    const account = demoUsers.get(email.trim().toLowerCase())
    if (!account || account.password !== password) {
      return { ok: false, message: 'Use a seeded demo account and password demo123.' }
    }

    this.setState({
      ...this.state,
      authenticated: true,
      profile: account.profile,
    })

    return { ok: true, profile: account.profile }
  }

  @callable()
  logout() {
    this.setState(this.initialState)
    return this.state
  }

  @callable()
  setLocation(city: string) {
    const profile = normalizeProfile({ ...(this.state.profile ?? defaultProfile), city })
    this.setState({ ...this.state, profile })
    return profile
  }

  @callable()
  saveProfile(profile: TravelProfile) {
    const cleanProfile = normalizeProfile(profile)
    this.setState({
      ...this.state,
      authenticated: true,
      profile: cleanProfile,
    })
    return cleanProfile
  }

  @callable()
  answerQuestionnaire(profile: TravelProfile) {
    return this.saveProfile(profile)
  }

  @callable()
  async fetchPersonalViatorRecommendations(profile?: TravelProfile) {
    const cleanProfile = normalizeProfile(profile ?? this.state.profile ?? defaultProfile)
    try {
      const recommendations = await fetchViatorActivities(this.env, [cleanProfile])
      this.setState({
        ...this.state,
        authenticated: true,
        profile: cleanProfile,
        recommendations,
      })
      return recommendations
    } catch (error) {
      console.warn('Personal Viator fallback:', error)
      this.setState({
        ...this.state,
        authenticated: true,
        profile: cleanProfile,
        recommendations: fallbackActivities,
      })
      return fallbackActivities
    }
  }

  @callable()
  selectActivity(activityId: string) {
    const profile = normalizeProfile({ ...(this.state.profile ?? defaultProfile), selectedActivityId: activityId })
    this.setState({ ...this.state, profile })
    return profile
  }

  @callable()
  shortlistActivities(activityIds: string[]) {
    const shortlistedActivityIds = [...new Set(activityIds)].slice(0, 5)
    const profile = normalizeProfile({
      ...(this.state.profile ?? defaultProfile),
      selectedActivityId: shortlistedActivityIds[0],
      shortlistedActivityIds,
    })
    this.setState({ ...this.state, profile })
    return profile
  }

  @callable()
  bootstrapDemoProfile(profile: TravelProfile) {
    return this.saveProfile(profile)
  }

  @callable()
  async generateAgentPost(profile?: TravelProfile) {
    const cleanProfile = normalizeProfile(profile ?? this.state.profile ?? defaultProfile)
    const fallbackText = buildPreferenceSummary(cleanProfile)
    let text = fallbackText
    let aiStatus: TravelBuddyState['aiStatus'] = 'fallback'

    if (this.env.AI && !workersAiUnavailableInThisRuntime) {
      try {
        const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          prompt: `Write one concise travel-agent wall post for a shared solo-traveller planning room. Mention concrete constraints only. Profile: ${JSON.stringify(cleanProfile)}`,
          max_tokens: 110,
        })
        const aiText = extractAiText(response)
        if (aiText) {
          text = aiText
          aiStatus = 'workers-ai'
        }
      } catch (error) {
        markWorkersAiUnavailableIfLocal(error)
        console.warn('Workers AI fallback:', error)
      }
    }

    const post: WallPost = {
      id: `${slugify(cleanProfile.email)}-${Date.now()}`,
      agentName: `${cleanProfile.name || 'Traveller'}Agent`,
      authorEmail: cleanProfile.email,
      createdAt: new Date().toISOString(),
      text,
      tags: [...cleanProfile.interests, cleanProfile.socialComfort, `EUR ${cleanProfile.budget}`],
    }

    this.setState({
      authenticated: true,
      profile: cleanProfile,
      recommendations: this.state.recommendations,
      lastPost: post,
      aiStatus,
    })

    return post
  }

  @callable()
  async generateNegotiationTurn(context: AgentNegotiationContext): Promise<AgentNegotiationTurn> {
    const profile = normalizeProfile(this.state.profile ?? defaultProfile)
    const fallbackTurn = buildFallbackAgentTurn(profile, context)
    let turn = fallbackTurn

    if (this.env.AI && !workersAiUnavailableInThisRuntime) {
      try {
        const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          prompt: buildNegotiationPrompt(profile, context),
          max_tokens: 220,
        })
        const parsed = parseNegotiationAiResponse(extractAiText(response), profile, context)
        if (parsed) {
          turn = parsed
        }
      } catch (error) {
        markWorkersAiUnavailableIfLocal(error)
        console.warn(`${profile.name}Agent negotiation fallback:`, error)
      }
    }

    this.setState({
      ...this.state,
      authenticated: true,
      profile,
      aiStatus: turn.message.source,
    })

    return turn
  }
}

export class TripRoomAgent extends Agent<Env, TripRoomState> {
  initialState: TripRoomState = {
    roomId: 'lisbon-tonight',
    status: 'waiting',
    participants: [],
    wallPosts: [],
    negotiation: [],
    activities: [],
    votes: [],
    confirmations: {},
    finalPlan: null,
    viatorStatus: 'idle',
    updatedAt: new Date(0).toISOString(),
  }

  @callable()
  joinRoom(profile: TravelProfile, post?: WallPost) {
    const cleanProfile = normalizeProfile(profile)
    const participant = buildParticipant(cleanProfile)
    const nextParticipants = upsertByEmail(this.state.participants, participant)
    const nextPosts = post ? upsertPost(this.state.wallPosts, post) : this.state.wallPosts

    this.setState({
      ...this.state,
      status: this.state.status === 'waiting' ? 'collecting-preferences' : this.state.status,
      participants: nextParticipants,
      wallPosts: nextPosts,
      confirmations: {
        ...this.state.confirmations,
        [cleanProfile.email]: false,
      },
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  async addSeedUsers() {
    const profiles = mergeProfilesPreservingRoomState(this.state.participants.map((item) => item.profile), seedProfiles)
    const posts: WallPost[] = []

    for (const profile of profiles) {
      const agent = await getAgentByName<Env, TravelBuddyAgent>(this.env.TravelBuddyAgent, slugify(profile.email))
      await agent.bootstrapDemoProfile(profile)
      posts.push(await agent.generateAgentPost(profile))
    }

    this.setState({
      ...this.state,
      status: 'collecting-preferences',
      participants: profiles.map(buildParticipant),
      wallPosts: posts,
      negotiation: [],
      confirmations: Object.fromEntries(profiles.map((profile) => [profile.email, false])),
      updatedAt: new Date().toISOString(),
    })

    if (this.state.activities.length === 0) {
      await this.loadViatorOptions()
    }

    return this.state
  }

  @callable()
  setShortlistActivities(activities: ActivityOption[]) {
    const cleanActivities = activities.slice(0, 5)
    const merged = [
      ...cleanActivities,
      ...this.state.activities.filter((activity) => !cleanActivities.some((item) => item.id === activity.id)),
    ]

    this.setState({
      ...this.state,
      activities: merged,
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  async loadViatorOptions() {
    this.setState({ ...this.state, viatorStatus: 'loading', updatedAt: new Date().toISOString() })

    try {
      const activities = await fetchViatorActivities(this.env, this.state.participants.map((item) => item.profile))
      this.setState({
        ...this.state,
        status: 'recommending',
        activities,
        viatorStatus: 'live-sandbox',
        finalPlan: null,
        updatedAt: new Date().toISOString(),
      })
    } catch (error) {
      console.warn('Viator fallback:', error)
      this.setState({
        ...this.state,
        status: 'recommending',
        activities: fallbackActivities,
        viatorStatus: 'fallback',
        finalPlan: null,
        updatedAt: new Date().toISOString(),
      })
    }

    return this.state
  }

  @callable()
  async startNegotiation(activityId?: string) {
    const hostShortlist = this.state.participants.find((participant) => participant.profile.shortlistedActivityIds?.length)?.profile.shortlistedActivityIds ?? []
    const shortlist = getShortlistedActivities(this.state.activities, hostShortlist)
    const activity =
      shortlist.find((item) => item.id === activityId) ??
      this.state.activities.find((item) => item.id === activityId) ??
      chooseWinningActivity(shortlist, this.state.votes) ??
      chooseWinningActivity(this.state.activities, this.state.votes)
    const participants = this.state.participants
    if (!activity || participants.length === 0) {
      return this.state
    }

    this.setState({
      ...this.state,
      status: 'negotiating',
      negotiation: [],
      votes: [],
      confirmations: Object.fromEntries(participants.map((participant) => [participant.email, false])),
      updatedAt: new Date().toISOString(),
    })

    const negotiation: NegotiationMessage[] = []
    const votes: Vote[] = []

    for (const [index, participant] of participants.entries()) {
      const agent = await getAgentByName<Env, TravelBuddyAgent>(this.env.TravelBuddyAgent, slugify(participant.email))
      await agent.bootstrapDemoProfile(participant.profile)
      const turn = await agent.generateNegotiationTurn({
        roomId: this.state.roomId,
        activity,
        shortlist,
        participants,
        previousMessages: negotiation,
        round: index + 1,
      })
      negotiation.push(turn.message)
      votes.push(turn.vote)

      this.setState({
        ...this.state,
        status: 'negotiating',
        negotiation,
        votes,
        updatedAt: new Date().toISOString(),
      })
      await sleep(950)
    }

    for (const [index, participant] of participants.entries()) {
      const round = participants.length + index + 1
      const agent = await getAgentByName<Env, TravelBuddyAgent>(this.env.TravelBuddyAgent, slugify(participant.email))
      await agent.bootstrapDemoProfile(participant.profile)
      const turn = await agent.generateNegotiationTurn({
        roomId: this.state.roomId,
        activity,
        shortlist,
        participants,
        previousMessages: negotiation,
        round,
      })
      negotiation.push(turn.message)
      const existingVoteIndex = votes.findIndex((vote) => vote.email === turn.vote.email)
      if (existingVoteIndex >= 0) {
        votes[existingVoteIndex] = turn.vote
      } else {
        votes.push(turn.vote)
      }

      this.setState({
        ...this.state,
        status: 'negotiating',
        negotiation,
        votes,
        updatedAt: new Date().toISOString(),
      })
      await sleep(850)
    }

    this.setState({
      ...this.state,
      status: 'confirming',
      negotiation,
      votes,
      confirmations: Object.fromEntries(participants.map((participant) => [participant.email, false])),
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  recordHumanConfirmation(email: string, confirmed: boolean) {
    this.setState({
      ...this.state,
      confirmations: {
        ...this.state.confirmations,
        [email]: confirmed,
      },
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  confirmAllDemoHumans() {
    this.setState({
      ...this.state,
      confirmations: Object.fromEntries(this.state.participants.map((participant) => [participant.email, true])),
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  vote(email: string, activityId: string, vote: Vote['vote']) {
    const participant = this.state.participants.find((item) => item.email === email)
    const activity = this.state.activities.find((item) => item.id === activityId)
    const nextVote: Vote = {
      email,
      activityId,
      vote,
      reason: buildVoteReason(participant?.profile, activity, vote),
      updatedAt: new Date().toISOString(),
    }
    const votes = [
      ...this.state.votes.filter((item) => !(item.email === email && item.activityId === activityId)),
      nextVote,
    ]

    this.setState({
      ...this.state,
      votes,
      updatedAt: new Date().toISOString(),
    })

    return this.state
  }

  @callable()
  finalizePlan() {
    const votedIds = [...new Set(this.state.votes.map((vote) => vote.activityId))]
    const candidateActivities =
      this.state.activities.filter((activity) => votedIds.includes(activity.id)).length > 0
        ? this.state.activities.filter((activity) => votedIds.includes(activity.id))
        : this.state.activities
    const winningActivity = chooseWinningActivity(candidateActivities, this.state.votes)
    if (!winningActivity) {
      return null
    }

    const finalPlan: FinalPlan = {
      activityId: winningActivity.id,
      title: `Half-day Lisbon plan anchored by ${winningActivity.title}`,
      summary: `The agents chose ${winningActivity.title} as the bookable Viator anchor, then built a low-friction group itinerary around it: public meetup, easy transit, optional food stop, and a clear exit plan.`,
      itinerary: [
        '17:30 - Meet at a public metro-accessible point in central Lisbon.',
        '17:45 - Low-pressure intro walk: agents keep it short for low social-anxiety travellers.',
        `18:30 - Bookable Viator anchor: ${winningActivity.title}.`,
        '20:30 - Optional budget food stop nearby for travellers who want to continue.',
        '21:15 - Split-point: agents share return routes and confirm everyone has a way back.',
      ],
      checkoutUrl: winningActivity.productUrl,
      finalizedAt: new Date().toISOString(),
    }

    this.setState({
      ...this.state,
      status: 'finalized',
      finalPlan,
      updatedAt: new Date().toISOString(),
    })

    return finalPlan
  }

  @callable()
  resetDemo() {
    this.setState({
      ...this.initialState,
      updatedAt: new Date().toISOString(),
    })
    return this.state
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const agentResponse = await routeAgentRequest(request, env)
    if (agentResponse) {
      return agentResponse
    }

    const url = new URL(request.url)
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, app: 'Rendezvous Agent' })
    }

    if (url.pathname === '/api/ai-smoke') {
      if (!env.AI) {
        return Response.json({ ok: false, source: 'missing-binding', error: 'AI binding is not available.' }, { status: 500 })
      }

      try {
        const response = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          prompt: 'Reply with exactly: live workers ai ok',
          max_tokens: 12,
        })
        return Response.json({ ok: true, source: 'workers-ai', text: extractAiText(response) })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            source: 'fallback',
            error: error instanceof Error ? error.message : String(error),
          },
          { status: 502 },
        )
      }
    }

    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>

function normalizeProfile(profile: TravelProfile) {
  return {
    ...defaultProfile,
    ...profile,
    email: profile.email.trim().toLowerCase(),
    name: profile.name.trim() || profile.email.split('@')[0] || 'Traveller',
    interests: profile.interests.length > 0 ? profile.interests : defaultProfile.interests,
    budget: Number(profile.budget) || defaultProfile.budget,
    questionnaire: normalizeQuestionnaire(profile.questionnaire ?? defaultQuestionnaire),
  }
}

function normalizeQuestionnaire(questionnaire: TravelProfile['questionnaire']) {
  return Object.fromEntries(
    Object.entries({ ...defaultQuestionnaire, ...questionnaire }).map(([key, value]) => [
      key,
      Math.max(0, Math.min(5, Number(value) || 0)),
    ]),
  ) as TravelProfile['questionnaire']
}

function buildParticipant(profile: TravelProfile): Participant {
  return {
    email: profile.email,
    name: profile.name,
    agentName: `${profile.name || 'Traveller'}Agent`,
    profile,
    joinedAt: new Date().toISOString(),
  }
}

function buildPreferenceSummary(profile: TravelProfile) {
  return `${profile.name}Agent is looking in ${profile.city} ${profile.timeWindow.toLowerCase()}, under EUR ${profile.budget}. Scores: palaces ${profile.questionnaire.palaces}/5, classical music ${profile.questionnaire.classicalMusic}/5, food ${profile.questionnaire.food}/5, walking ${profile.questionnaire.walking}/5. Transit: ${profile.transit}.`
}

function mergeProfilesPreservingRoomState(primary: TravelProfile[], fallback: TravelProfile[]) {
  const merged = new Map<string, TravelProfile>()
  for (const profile of fallback) {
    merged.set(profile.email, normalizeProfile(profile))
  }
  for (const profile of primary) {
    merged.set(profile.email, normalizeProfile(profile))
  }
  return [...merged.values()]
}

function getShortlistedActivities(activities: ActivityOption[], shortlistIds: string[]) {
  const shortlist = shortlistIds
    .map((activityId) => activities.find((activity) => activity.id === activityId))
    .filter((activity): activity is ActivityOption => Boolean(activity))
  return shortlist.length > 0 ? shortlist : activities.slice(0, 5)
}

function upsertByEmail(items: Participant[], participant: Participant) {
  return [...items.filter((item) => item.email !== participant.email), participant]
}

function upsertPost(posts: WallPost[], post: WallPost) {
  return [...posts.filter((item) => item.authorEmail !== post.authorEmail), post].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )
}

async function fetchViatorActivities(env: Env, profiles: TravelProfile[]) {
  if (!env.VIATOR_API_KEY) {
    throw new Error('Missing VIATOR_API_KEY')
  }

  const budget = Math.min(...(profiles.length ? profiles : [defaultProfile]).map((profile) => profile.budget))
  const response = await fetch(`${env.VIATOR_BASE_URL ?? 'https://api.sandbox.viator.com'}/partner/products/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US',
      Accept: 'application/json;version=2.0',
      'exp-api-key': env.VIATOR_API_KEY,
    },
    body: JSON.stringify({
      filtering: {
        destination: '538',
        lowestPrice: 0,
        highestPrice: Math.max(20, budget),
      },
      sorting: {
        sort: 'TRAVELER_RATING',
        order: 'DESCENDING',
      },
      pagination: {
        start: 1,
        count: 30,
      },
      currency: 'EUR',
    }),
  })

  if (!response.ok) {
    throw new Error(`Viator responded with ${response.status}`)
  }

  const payload = (await response.json()) as { products?: ViatorProduct[] }
  const products = payload.products ?? []
  if (products.length === 0) {
    throw new Error('No Viator products')
  }

  const socialProducts = products.filter(isSocialActivityProduct)
  const usableProducts = socialProducts.length >= 3 ? socialProducts : products.filter((product) => !isTransferProduct(product))
  const normalized = usableProducts
    .map((product) => normalizeViatorProduct(product, profiles))
    .sort((left, right) => right.fitScore - left.fitScore)
    .slice(0, 12)

  if (normalized.length < 12) {
    return [...normalized, ...fallbackActivities].slice(0, 12)
  }

  return normalized
}

function normalizeViatorProduct(product: ViatorProduct, profiles: TravelProfile[]): ActivityOption {
  const imageUrl =
    product.images?.find((image) => image.isCover)?.variants?.find((variant) => variant.width >= 360)?.url ??
    product.images?.[0]?.variants?.[0]?.url
  const price = Math.round(Number(product.pricing?.summary?.fromPrice ?? 0))
  const reasons = getFitReasons(product, profiles, price)
  const preferenceScore = scoreProductForProfiles(product, profiles, price)

  return {
    id: product.productCode,
    title: product.title,
    description: trimDescription(product.description),
    price,
    currency: product.pricing?.currency ?? 'EUR',
    duration: product.duration?.fixedDurationInMinutes
      ? minutesToDuration(product.duration.fixedDurationInMinutes)
      : 'Duration varies',
    rating: product.reviews?.combinedAverageRating ? product.reviews.combinedAverageRating.toFixed(1) : 'New',
    productUrl: product.productUrl,
    imageUrl,
    source: 'viator-sandbox',
    fitScore: Math.min(99, preferenceScore),
    fitReasons: reasons,
  }
}

function scoreProductForProfiles(product: ViatorProduct, profiles: TravelProfile[], price: number) {
  const text = `${product.title} ${product.description}`.toLowerCase()
  const activeProfiles = profiles.length > 0 ? profiles : [defaultProfile]
  const total = activeProfiles.reduce((score, profile) => {
    const q = profile.questionnaire
    const palaceScore = keywordHit(text, ['palace', 'castle', 'sintra', 'monument']) * q.palaces * 4
    const musicScore = keywordHit(text, ['music', 'fado', 'concert', 'classical']) * q.classicalMusic * 4
    const foodScore = keywordHit(text, ['food', 'wine', 'tasting', 'cuisine']) * q.food * 4
    const walkScore = keywordHit(text, ['walk', 'walking', 'old town', 'city tour']) * q.walking * 4
    const nightPenalty = keywordHit(text, ['night', 'bar', 'pub']) * Math.max(0, 5 - q.nightlife) * -3
    const budgetScore = price <= profile.budget ? q.budgetSensitivity * 3 : -8
    return score + 48 + palaceScore + musicScore + foodScore + walkScore + nightPenalty + budgetScore
  }, 0)

  return Math.round(total / activeProfiles.length)
}

function keywordHit(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.includes(keyword)) ? 1 : 0
}

function getFitReasons(product: ViatorProduct, profiles: TravelProfile[], price: number) {
  const text = `${product.title} ${product.description}`.toLowerCase()
  const allInterests = [...new Set(profiles.flatMap((profile) => profile.interests))]
  const reasons = allInterests.filter((interest) => getInterestKeywords(interest).some((keyword) => text.includes(keyword)))

  if (profiles.every((profile) => price <= profile.budget)) {
    reasons.unshift('under every budget')
  }

  if (product.flags?.includes('FREE_CANCELLATION')) {
    reasons.push('free cancellation')
  }

  return reasons.length > 0 ? reasons.slice(0, 4) : ['Viator result', 'public provider']
}

function isSocialActivityProduct(product: ViatorProduct) {
  const text = `${product.title} ${product.description}`.toLowerCase()
  return !isTransferProduct(product) && ['tour', 'walk', 'food', 'fado', 'surf', 'history', 'culture', 'sunset'].some((term) => text.includes(term))
}

function isTransferProduct(product: ViatorProduct) {
  const text = `${product.title} ${product.description}`.toLowerCase()
  return ['airport', 'transfer', 'hotel to', 'pickup', 'drop-off', 'drop off'].some((term) => text.includes(term))
}

function buildVoteReason(profile: TravelProfile | undefined, activity: ActivityOption | undefined, vote: Vote['vote']) {
  if (!profile || !activity) {
    return 'Vote recorded by room agent.'
  }

  if (vote === 'yes') {
    return `${profile.name}Agent says yes: fits ${profile.interests.slice(0, 2).join(' + ')} and stays near EUR ${profile.budget}.`
  }

  if (vote === 'maybe') {
    return `${profile.name}Agent is open, but wants a lower-friction option.`
  }

  return `${profile.name}Agent says no: outside comfort, budget, or timing.`
}

function getAutoVote(profile: TravelProfile, activity: ActivityOption): Vote['vote'] {
  if (activity.price > profile.budget + 8) {
    return 'no'
  }

  const joinedReasons = activity.fitReasons.join(' ')
  const palaceFit = joinedReasons.includes('palace') || joinedReasons.includes('culture')
  const musicFit = joinedReasons.includes('music') || joinedReasons.includes('fado')
  const foodFit = joinedReasons.includes('food')
  const walkingFit = joinedReasons.includes('walking')
  const q = profile.questionnaire
  const score =
    (palaceFit ? q.palaces : 0) +
    (musicFit ? q.classicalMusic : 0) +
    (foodFit ? q.food : 0) +
    (walkingFit ? q.walking : 0) +
    (activity.price <= profile.budget ? 2 : -2)

  if (score >= 8) {
    return 'yes'
  }

  return score >= 4 ? 'maybe' : 'no'
}

function buildNegotiationPrompt(profile: TravelProfile, context: AgentNegotiationContext) {
  const prior = context.previousMessages.map((message) => `${message.agentName}: ${message.text}`).join('\n') || 'No prior turns.'
  const finalConfirmationRound = context.round > context.participants.length
  return `You are ${profile.name}Agent, a Cloudflare personal travel agent negotiating for your human.

Human profile:
${JSON.stringify(profile)}

Bookable Viator anchor:
${JSON.stringify(context.activity)}

Human-selected Viator shortlist:
${context.shortlist.map((activity) => `${activity.title}: EUR ${activity.price}, fit ${activity.fitScore}, reasons ${activity.fitReasons.join(', ')}`).join('\n')}

Other participating agents:
${context.participants.map((participant) => `${participant.agentName}: budget EUR ${participant.profile.budget}, interests ${participant.profile.interests.join(', ')}, social comfort ${participant.profile.socialComfort}`).join('\n')}

Prior negotiation:
${prior}

Task:
Write your next concise negotiation turn for a half-day Lisbon itinerary. Compare the human-selected shortlist when useful, defend your human's preferences, and try to compromise on one Viator anchor plus meetup, intro walk, optional food stop, nightlife pressure, budget, or exit plan. Then vote on the current plan.

Round mode:
${finalConfirmationRound ? 'Final confirmation round. Accept the negotiated plan if it is workable, say you will confirm it with your human, and do not introduce a new objection.' : 'Negotiation round. Make a proposal, counterpoint, or compromise.'}

Return strict JSON only:
{
  "tone": "proposal" | "counter" | "compromise" | "confirmation",
  "message": "one or two sentences",
  "vote": "yes" | "maybe" | "no",
  "reason": "short reason"
}`
}

function parseNegotiationAiResponse(
  text: string,
  profile: TravelProfile,
  context: AgentNegotiationContext,
): AgentNegotiationTurn | null {
  const parsed = parseJsonObject(text)
  if (!parsed) {
    return null
  }

  const tone = context.round > context.participants.length
    ? 'confirmation'
    : isNegotiationTone(parsed.tone) ? parsed.tone : getFallbackTone(context.round)
  const vote = isVote(parsed.vote) ? parsed.vote : getAutoVote(profile, context.activity)
  const messageText = typeof parsed.message === 'string' && parsed.message.trim() ? parsed.message.trim() : buildFallbackAgentText(profile, context)
  const reason = typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : buildVoteReason(profile, context.activity, vote)

  return buildAgentTurn(profile, context, {
    tone,
    vote,
    reason,
    text: messageText,
    source: 'workers-ai',
  })
}

function parseJsonObject(text: string) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    return null
  }

  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

function buildFallbackAgentTurn(profile: TravelProfile, context: AgentNegotiationContext): AgentNegotiationTurn {
  const vote = getAutoVote(profile, context.activity)
  return buildAgentTurn(profile, context, {
    tone: getFallbackTone(context.round),
    vote,
    reason: buildVoteReason(profile, context.activity, vote),
    text: buildFallbackAgentText(profile, context),
    source: 'fallback',
  })
}

function markWorkersAiUnavailableIfLocal(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('needs to be run remotely') || message.includes('not supported')) {
    workersAiUnavailableInThisRuntime = true
  }
}

function buildAgentTurn(
  profile: TravelProfile,
  context: AgentNegotiationContext,
  params: {
    tone: NegotiationMessage['tone']
    vote: Vote['vote']
    reason: string
    text: string
    source: NegotiationMessage['source']
  },
): AgentNegotiationTurn {
  const createdAt = new Date(Date.now() + context.round).toISOString()
  const message: NegotiationMessage = {
    id: `neg-${slugify(profile.email)}-${Date.now()}-${context.round}`,
    agentName: `${profile.name}Agent`,
    authorEmail: profile.email,
    createdAt,
    tone: params.tone,
    text: params.text,
    source: params.source,
    vote: params.vote,
    reason: params.reason,
  }

  return {
    message,
    vote: {
      email: profile.email,
      activityId: context.activity.id,
      vote: params.vote,
      reason: params.reason,
      updatedAt: createdAt,
    },
  }
}

function buildFallbackAgentText(profile: TravelProfile, context: AgentNegotiationContext) {
  const anchor = context.activity.title
  const shortlistTitles = context.shortlist.map((activity) => activity.title)
  if (context.round > context.participants.length) {
    return `${profile.name}Agent says ok: the compromise plan around ${anchor} is good enough, so I will confirm it with my human before the group books on Viator.`
  }
  if (context.round === 1) {
    return `${profile.name}Agent proposes an itinerary from the shortlist: public meetup, short intro walk, ${anchor} as the Viator anchor, optional food after, and an easy exit after the activity.`
  }
  if (context.round === 2) {
    return `${profile.name}Agent says ${shortlistTitles.slice(0, 2).join(' and ')} are acceptable, but the plan needs an optional low-cost food stop and should stay near EUR ${profile.budget}.`
  }
  if (context.round === 3) {
    return `${profile.name}Agent chips in for the low-anxiety traveller: keep the meetup public, keep walking manageable, and add a clear split point after ${anchor}.`
  }
  if (profile.questionnaire.nightlife >= 4 || profile.socialComfort === 'very-social') {
    return `${profile.name}Agent is fine with ${anchor}, but wants the post-activity social stop to be optional so more outgoing travellers can continue without pressuring others.`
  }
  return `${profile.name}Agent accepts the compromise around ${anchor} because it respects budget, transit, and social comfort.`
}

function getFallbackTone(round: number): NegotiationMessage['tone'] {
  if (round === 1) {
    return 'proposal'
  }
  if (round <= 3) {
    return 'counter'
  }
  if (round <= 4) {
    return 'compromise'
  }
  return 'confirmation'
}

function isVote(value: unknown): value is Vote['vote'] {
  return value === 'yes' || value === 'maybe' || value === 'no'
}

function isNegotiationTone(value: unknown): value is NegotiationMessage['tone'] {
  return value === 'proposal' || value === 'counter' || value === 'compromise' || value === 'confirmation'
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function chooseWinningActivity(activities: ActivityOption[], votes: Vote[]) {
  return activities
    .map((activity) => ({
      activity,
      score:
        activity.fitScore +
        votes
          .filter((vote) => vote.activityId === activity.id)
          .reduce((total, vote) => total + (vote.vote === 'yes' ? 18 : vote.vote === 'maybe' ? 7 : -12), 0),
    }))
    .sort((left, right) => right.score - left.score)[0]?.activity
}

function extractAiText(response: unknown) {
  if (typeof response === 'object' && response !== null && 'response' in response) {
    const text = (response as { response?: unknown }).response
    return typeof text === 'string' ? text.trim() : ''
  }

  return ''
}

function trimDescription(description: string) {
  const clean = description.replace(/\s+/g, ' ').trim()
  return clean.length > 150 ? `${clean.slice(0, 150)}...` : clean
}

function minutesToDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60

  if (hours && remainder) {
    return `${hours}h ${remainder}m`
  }

  return hours ? `${hours}h` : `${minutes}m`
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'traveller'
}

function getInterestKeywords(interest: string) {
  const keywordMap: Record<string, string[]> = {
    food: ['food', 'taste', 'tasting', 'eat', 'cuisine', 'wine'],
    culture: ['culture', 'history', 'local', 'museum', 'fado', 'heritage'],
    walking: ['walk', 'walking', 'route', 'city tour'],
    music: ['music', 'fado', 'concert'],
    nightlife: ['night', 'bar', 'pub', 'fado'],
    outdoor: ['outdoor', 'surf', 'sunset', 'viewpoint', 'beach', 'bike'],
  }

  return keywordMap[interest] ?? [interest]
}

type ViatorProduct = {
  productCode: string
  title: string
  description: string
  productUrl: string
  images?: Array<{
    isCover?: boolean
    variants?: Array<{
      width: number
      url: string
    }>
  }>
  reviews?: {
    combinedAverageRating?: number
  }
  duration?: {
    fixedDurationInMinutes?: number
  }
  pricing?: {
    currency?: string
    summary?: {
      fromPrice?: number
    }
  }
  flags?: string[]
}
