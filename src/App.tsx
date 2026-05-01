import { useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAgent } from 'agents/react'
import {
  Bot,
  Check,
  Cloud,
  Loader2,
  MapPin,
  RefreshCw,
  Sparkles,
  Ticket,
  Users,
  Vote,
} from 'lucide-react'
import './App.css'
import {
  defaultQuestionnaire,
  defaultProfile,
  interestOptions,
  roomName,
  type ActivityOption,
  type FinalPlan,
  type NegotiationMessage,
  type TravelBuddyState,
  type TravelProfile,
  type TripRoomState,
  type Vote as RoomVote,
  type WallPost,
} from './shared'

const initialBuddyState: TravelBuddyState = {
  authenticated: false,
  profile: null,
  recommendations: [],
  lastPost: null,
  aiStatus: 'idle',
}

const initialRoomState: TripRoomState = {
  roomId: roomName,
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

const questionFields: Array<{ key: keyof TravelProfile['questionnaire']; label: string }> = [
  { key: 'palaces', label: 'Palaces' },
  { key: 'classicalMusic', label: 'Classical music / fado' },
  { key: 'food', label: 'Food' },
  { key: 'walking', label: 'Walking' },
  { key: 'nightlife', label: 'Nightlife' },
  { key: 'socialComfort', label: 'Social energy' },
  { key: 'budgetSensitivity', label: 'Budget strictness' },
]

type DemoStep = 'profile' | 'recommend' | 'match' | 'book'

function App() {
  const [login, setLogin] = useStoredLogin()
  const [password, setPassword] = useState('demo123')
  const [profile, setProfile] = useState<TravelProfile>({
    ...defaultProfile,
    email: login.email,
    name: login.name,
  })
  const [buddyState, setBuddyState] = useState<TravelBuddyState>(initialBuddyState)
  const [roomState, setRoomState] = useState<TripRoomState>(initialRoomState)
  const [selectedActivityId, setSelectedActivityId] = useState('')
  const [shortlistedActivityIds, setShortlistedActivityIds] = useState<string[]>([])
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [loginError, setLoginError] = useState('')
  const [activeStep, setActiveStep] = useState<DemoStep>('profile')
  const [hasEnteredDemo, setHasEnteredDemo] = useState(false)
  const [displayedNegotiation, setDisplayedNegotiation] = useState<NegotiationMessage[]>([])

  const emailSlug = useMemo(() => slugify(login.email || 'guest@example.com'), [login.email])
  const buddyAgent = useAgent<TravelBuddyState>({
    agent: 'TravelBuddyAgent',
    name: emailSlug,
    onStateUpdate: (state) => {
      const nextState = hydrateBuddyState(state)
      setBuddyState(nextState)
      if (state.profile) {
        setProfile(hydrateProfile(state.profile))
      }
    },
  })
  const roomAgent = useAgent<TripRoomState>({
    agent: 'TripRoomAgent',
    name: roomName,
    onStateUpdate: (state) => {
      setRoomState(hydrateRoomState(state))
      if (shortlistedActivityIds.length === 0 && state.activities[0]) {
        setShortlistedActivityIds([state.activities[0].id])
      }
    },
  })

  const recommendationOptions = useMemo(
    () => expandRecommendationOptions(buddyState.recommendations),
    [buddyState.recommendations],
  )
  const shortlistOptions = getShortlistOptions(
    [...recommendationOptions, ...roomState.activities],
    shortlistedActivityIds,
  )
  const selectedActivity =
    roomState.activities.find((activity) => activity.id === selectedActivityId) ??
    recommendationOptions.find((activity) => activity.id === selectedActivityId) ??
    shortlistOptions[0] ??
    roomState.activities[0] ??
    recommendationOptions[0]
  const myVote = roomState.votes.find((vote) => vote.email === profile.email && vote.activityId === selectedActivity?.id)
  const confirmedCount = Object.values(roomState.confirmations).filter(Boolean).length
  const visibleNegotiation = displayedNegotiation

  async function runAction(label: string, action: () => Promise<unknown>, timeoutMs = 18000) {
    setBusyAction(label)
    try {
      await withTimeout(action(), timeoutMs, `${label} timed out`)
    } catch (error) {
      console.warn(`${label} action failed`, error)
    } finally {
      setBusyAction(null)
    }
  }

  async function savePreferences() {
    await runAction('save', async () => {
      await buddyAgent.call('saveProfile', [profile])
      const post = await buddyAgent.call<WallPost>('generateAgentPost', [profile])
      await roomAgent.call('joinRoom', [profile, post])
      setActiveStep('recommend')
    })
  }

  async function loginUser() {
    await runAction('login', async () => {
      setLoginError('')
      const result = await buddyAgent.call<{ ok: boolean; profile?: TravelProfile; message?: string }>('login', [
        login.email,
        password,
      ])
      if (result.profile) {
        setProfile(result.profile)
        setLogin({ email: result.profile.email, name: result.profile.name })
        setActiveStep('profile')
        setHasEnteredDemo(true)
        return
      }
      setLoginError(result.message ?? 'Login failed. Use a seeded demo account.')
    })
  }

  async function logoutAndStartOver() {
    await runAction('logout', async () => {
      await buddyAgent.call('logout')
      await roomAgent.call('resetDemo')
      const nextLogin = { email: 'raghav@example.com', name: 'Raghav' }
      localStorage.removeItem('rendezvous-login')
      setLogin(nextLogin)
      setPassword('demo123')
      setProfile({ ...defaultProfile, ...nextLogin })
      setBuddyState(initialBuddyState)
      setRoomState(initialRoomState)
      setSelectedActivityId('')
      setShortlistedActivityIds([])
      setDisplayedNegotiation([])
      setLoginError('')
      setActiveStep('profile')
      setHasEnteredDemo(false)
    })
  }

  async function setLisbon() {
    await runAction('location', async () => {
      const nextProfile = { ...profile, city: 'Lisbon' }
      setProfile(nextProfile)
      await buddyAgent.call('setLocation', ['Lisbon'])
    })
  }

  async function getRecommendations() {
    await runAction('recommend', async () => {
      await buddyAgent.call('answerQuestionnaire', [profile])
      const recommendations = await buddyAgent.call<ActivityOption[]>('fetchPersonalViatorRecommendations', [profile])
      if (recommendations[0]) {
        setShortlistedActivityIds([recommendations[0].id])
      }
      setActiveStep('recommend')
    })
  }

  function toggleRecommendation(activity: ActivityOption) {
    const nextIds = shortlistedActivityIds.includes(activity.id)
      ? shortlistedActivityIds.filter((activityId) => activityId !== activity.id)
      : [...shortlistedActivityIds, activity.id].slice(0, 5)
    setShortlistedActivityIds(nextIds)
    setSelectedActivityId(nextIds[0] ?? '')
    const updatedProfile = {
      ...profile,
      selectedActivityId: nextIds[0],
      shortlistedActivityIds: nextIds,
    }
    setProfile(updatedProfile)
    buddyAgent.call('shortlistActivities', [nextIds]).catch((error) => {
      console.warn('shortlist action failed', error)
    })
  }

  async function findOtherTravellers() {
    await runAction('find', async () => {
      const shortlistIds = shortlistedActivityIds.length > 0 ? shortlistedActivityIds : recommendationOptions[0] ? [recommendationOptions[0].id] : []
      if (shortlistIds.length === 0) {
        return
      }

      setShortlistedActivityIds(shortlistIds)
      setSelectedActivityId(shortlistIds[0])
      setDisplayedNegotiation([])
      flushSync(() => {
        setActiveStep('match')
      })
      const updatedProfile = { ...profile, selectedActivityId: shortlistIds[0], shortlistedActivityIds: shortlistIds }
      await buddyAgent.call('saveProfile', [updatedProfile])
      const post = await buddyAgent.call<WallPost>('generateAgentPost', [updatedProfile])
      await roomAgent.call('joinRoom', [updatedProfile, post])
      await roomAgent.call('setShortlistActivities', [shortlistOptions])
      await roomAgent.call('addSeedUsers')
      await delay(300)
      await playNegotiation(shortlistIds[0], false)
    }, 60000)
  }

  async function castVote(vote: RoomVote['vote']) {
    if (!selectedActivity) {
      return
    }

    await runAction(`vote-${vote}`, async () => {
      await roomAgent.call('vote', [profile.email, selectedActivity.id, vote])
    })
  }

  async function finalizePlan() {
    await runAction('finalize', async () => {
      await roomAgent.call<FinalPlan | null>('finalizePlan')
      setActiveStep('book')
    })
  }

  async function runNegotiation() {
    await runAction('negotiate', async () => {
      setDisplayedNegotiation([])
      await playNegotiation(selectedActivityId || shortlistedActivityIds[0], true)
      setActiveStep('match')
    }, 60000)
  }

  async function playNegotiation(activityId?: string, loadActivitiesIfMissing = false) {
    if (loadActivitiesIfMissing && roomState.activities.length === 0) {
      await roomAgent.call('loadViatorOptions')
    }
    const nextRoomState = await roomAgent.call<TripRoomState>('startNegotiation', [activityId])
    const messages = hydrateRoomState(nextRoomState).negotiation
    for (let index = 0; index < messages.length; index += 1) {
      await delay(620)
      flushSync(() => {
        setDisplayedNegotiation(messages.slice(0, index + 1))
      })
    }
  }

  async function confirmMe() {
    await runAction('confirm-me', async () => {
      await roomAgent.call('recordHumanConfirmation', [profile.email, true])
    })
  }

  async function confirmAll() {
    await runAction('confirm-all', async () => {
      await roomAgent.call('confirmAllDemoHumans')
      setActiveStep('book')
    })
  }

  if (!hasEnteredDemo) {
    return (
      <main className="landing-screen">
        <section className="landing-copy">
          <div className="brand-row">
            <span className="brand-mark">
              <Sparkles size={22} />
            </span>
            <div>
              <p className="eyebrow">Agents Day Lisbon demo</p>
              <h1>Rendezvous Agent</h1>
            </div>
          </div>
          <h2>Personal agents turn lonely free time into coordinated micro-adventures.</h2>
          <div className="proof-grid">
            <span><Cloud size={16} /> Cloudflare Agents</span>
            <span><MapPin size={16} /> Viator sandbox</span>
            <span><Users size={16} /> Multi-agent wall</span>
          </div>
        </section>

        <section className="login-card panel">
          <p className="eyebrow">Seeded DB login</p>
          <h2>Start the demo</h2>
          <label className="field">
            <span>Email</span>
            <input
              value={login.email}
              onChange={(event) => {
                const email = event.target.value
                setLogin({ ...login, email })
                setProfile({ ...profile, email })
              }}
              placeholder="raghav@example.com"
              type="email"
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" />
          </label>
          {loginError && <p className="form-error">{loginError}</p>}
          <button className="primary-action" type="button" onClick={loginUser} disabled={busyAction !== null}>
            {busyAction === 'login' ? <Loader2 className="spin" size={17} /> : <Cloud size={17} />}
            Login as personal agent
          </button>
          <p className="tiny-note">Try raghav@example.com, alice@example.com, maya@example.com, or bob@example.com. Password: demo123.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="demo-screen">
      <header className="demo-header">
        <div className="brand-row">
          <span className="brand-mark small">
            <Sparkles size={18} />
          </span>
          <div>
            <p className="eyebrow">Cloudflare personal agent: TravelBuddyAgent:{emailSlug}</p>
            <h1>Rendezvous Agent</h1>
          </div>
        </div>
        <div className="header-actions">
          <StatusPill label="Viator" value={roomState.viatorStatus.replace('-', ' ')} />
          <StatusPill label="Workers AI" value={buddyState.aiStatus === 'workers-ai' ? 'used' : 'fallback'} />
          <button className="icon-action" type="button" onClick={logoutAndStartOver} disabled={busyAction !== null} title="Logout and start over">
            <RefreshCw size={17} />
          </button>
        </div>
      </header>

      <nav className="step-tabs" aria-label="Demo steps">
        {[
          ['profile', '1. Preferences'],
          ['recommend', '2. Itinerary anchor'],
          ['match', '3. Agent wall'],
          ['book', '4. Book'],
        ].map(([step, label]) => (
          <button
            className={activeStep === step ? 'step-tab is-active' : 'step-tab'}
            key={step}
            type="button"
            onClick={() => setActiveStep(step as DemoStep)}
          >
            {label}
          </button>
        ))}
      </nav>

      <section className="stage">
        {activeStep === 'profile' && (
          <div className="stage-grid profile-stage">
            <section className="panel stage-panel">
              <div className="panel-heading">
                <MapPin size={18} />
                <h2>Human Preferences</h2>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>City</span>
                  <input value={profile.city} onChange={(event) => setProfile({ ...profile, city: event.target.value })} />
                </label>
                <button className="secondary-action compact-button" type="button" onClick={setLisbon} disabled={busyAction !== null}>
                  Select Lisbon
                </button>
                <label className="field">
                  <span>When</span>
                  <input
                    value={profile.timeWindow}
                    onChange={(event) => setProfile({ ...profile, timeWindow: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Budget: EUR {profile.budget}</span>
                  <input
                    max="60"
                    min="20"
                    step="5"
                    type="range"
                    value={profile.budget}
                    onChange={(event) => setProfile({ ...profile, budget: Number(event.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Social comfort</span>
                  <select
                    value={profile.socialComfort}
                    onChange={(event) =>
                      setProfile({ ...profile, socialComfort: event.target.value as TravelProfile['socialComfort'] })
                    }
                  >
                    <option value="low-anxiety">Low anxiety</option>
                    <option value="balanced">Balanced</option>
                    <option value="very-social">Very social</option>
                  </select>
                </label>
                <label className="field">
                  <span>Transit</span>
                  <input value={profile.transit} onChange={(event) => setProfile({ ...profile, transit: event.target.value })} />
                </label>
              </div>
              <div className="chip-block">
                <span>Interests</span>
                <div className="chip-row">
                  {interestOptions.map((interest) => (
                    <button
                      className={profile.interests.includes(interest) ? 'chip is-selected' : 'chip'}
                      key={interest}
                      type="button"
                      onClick={() => toggleInterest(interest, profile, setProfile)}
                    >
                      {interest}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="panel stage-panel">
              <div className="panel-heading">
                <Bot size={18} />
                <h2>Agent Questions</h2>
              </div>
              <div className="question-list">
                {questionFields.map((question) => (
                  <label className="question-row" key={question.key}>
                    <span>{question.label}</span>
                    <input
                      max="5"
                      min="0"
                      type="range"
                      value={profile.questionnaire[question.key]}
                      onChange={(event) =>
                        setProfile({
                          ...profile,
                          questionnaire: {
                            ...profile.questionnaire,
                            [question.key]: Number(event.target.value),
                          },
                        })
                      }
                    />
                    <strong>{profile.questionnaire[question.key]}</strong>
                  </label>
                ))}
              </div>
              <button className="primary-action" type="button" onClick={savePreferences} disabled={busyAction !== null}>
                {busyAction === 'save' ? <Loader2 className="spin" size={17} /> : <Check size={17} />}
                Save and continue
              </button>
            </section>
          </div>
        )}

        {activeStep === 'recommend' && (
          <div className="stage-grid recommend-stage">
            <section className="panel stage-panel primary-stage-panel">
              <div className="panel-heading">
                <MapPin size={18} />
                <h2>Pick a Viator anchor for the half-day plan</h2>
                <span className={buddyState.recommendations.length ? 'source-badge live-sandbox' : 'source-badge'}>personal agent</span>
              </div>
              {recommendationOptions.length > 0 && (
                <p className="scroll-hint">{recommendationOptions.length} anchors available. Scroll this list to compare more options.</p>
              )}
              <div className="card-list three-up">
                {recommendationOptions.length === 0 && (
                  <EmptyState title="No anchor options yet" body="Your agent will call Viator, then use the best result as the fixed activity inside a broader group itinerary." />
                )}
                {recommendationOptions.map((activity) => (
                  <ActivityCard
                    activity={activity}
                    key={activity.id}
                    selected={shortlistedActivityIds.includes(activity.id)}
                    selectionIndex={shortlistedActivityIds.indexOf(activity.id) + 1}
                    disabled={!shortlistedActivityIds.includes(activity.id) && shortlistedActivityIds.length >= 5}
                    onClick={() => toggleRecommendation(activity)}
                  />
                ))}
              </div>
            </section>

            <aside className="panel stage-panel action-panel">
              <p className="eyebrow">Demo action</p>
              <h2>Choose up to 5 Viator anchors. The agents will negotiate one shared half-day itinerary around them.</h2>
              <ol className="action-steps">
                <li>Click Fetch Viator anchors if the list is empty.</li>
                <li>Select up to 5 anchors you would accept.</li>
                <li>Click Build group itinerary so agents can argue across your shortlist.</li>
              </ol>
              {shortlistOptions.length > 0 ? (
                <div className="selected-plan">
                  <p className="eyebrow">Your shortlist ({shortlistOptions.length}/5)</p>
                  <strong>{shortlistOptions.map((activity) => activity.title).join(' · ')}</strong>
                  <p>Agents will pick one final Viator anchor from this set.</p>
                </div>
              ) : (
                <EmptyState title="Select anchors" body="Pick 1-5 cards on the left before building the group itinerary." />
              )}
              <button className="primary-action" type="button" onClick={getRecommendations} disabled={busyAction !== null}>
                {busyAction === 'recommend' ? <Loader2 className="spin" size={17} /> : <Cloud size={17} />}
                Fetch Viator anchors
              </button>
              <button
                className="secondary-action"
                type="button"
                onClick={findOtherTravellers}
                disabled={busyAction !== null || shortlistOptions.length === 0}
              >
                <Users size={17} />
                Build group itinerary
              </button>
            </aside>
          </div>
        )}

        {activeStep === 'match' && (
          <div className="stage-grid match-stage">
            <section className="panel stage-panel primary-stage-panel agent-wall-panel">
              <div className="panel-heading">
                <Bot size={18} />
                <h2>Live Agent Negotiation</h2>
                <span className="source-badge">{visibleNegotiation.length || roomState.participants.length} turns</span>
              </div>
              <p className="conversation-intro">
                Watch each personal Cloudflare agent enter the room, defend its human's preferences, and converge on one itinerary.
              </p>
              <div className="wall-list">
                {roomState.wallPosts.length === 0 && visibleNegotiation.length === 0 && (
                  <EmptyState title="Room waiting" body="Build the group itinerary and the agents will start negotiating automatically." />
                )}
                {visibleNegotiation.length === 0 && roomState.wallPosts.map((post) => (
                  <article className="wall-post context-post" key={post.id}>
                    <div className="avatar">{post.agentName.slice(0, 1)}</div>
                    <div>
                      <div className="row-between">
                        <strong>{post.agentName}</strong>
                        <time>{formatTime(post.createdAt)}</time>
                      </div>
                      <p>{post.text}</p>
                      <TagRow tags={post.tags} />
                    </div>
                  </article>
                ))}
                {visibleNegotiation.map((message, index) => (
                  <article
                    className={`wall-post negotiation ${message.tone}`}
                    key={message.id}
                    style={{ animationDelay: `${index * 0.16}s` }}
                  >
                    <div className="avatar">{message.agentName.slice(0, 1)}</div>
                    <div>
                      <div className="row-between">
                        <strong>{index + 1}. {message.agentName}</strong>
                        <span className="message-meta">
                          <span className={message.source === 'workers-ai' ? 'mode-badge live' : 'mode-badge fallback'}>
                            {message.source === 'workers-ai' ? 'Live Workers AI' : 'Cloudflare Agent · Fallback'}
                          </span>
                          <time>{formatTime(message.createdAt)}</time>
                        </span>
                      </div>
                      <p>{message.text}</p>
                      <TagRow tags={[message.tone, message.vote]} />
                      <p className="reason-line">{message.reason}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <aside className="panel stage-panel action-panel">
              <p className="eyebrow">Coordination</p>
              <h2>{shortlistOptions.length > 1 ? `${shortlistOptions.length} anchors shortlisted` : selectedActivity ? `Half-day plan anchored by ${selectedActivity.title}` : 'Pick shared Viator anchors'}</h2>
              <p className="support-text">
                {roomState.participants.length} agents joined. {confirmedCount} humans confirmed. Agents negotiate which shortlist anchor wins, plus meetup, route, food, and exit.
              </p>
              {(busyAction === 'find' || busyAction === 'negotiate') && (
                <div className="agent-progress">
                  <Loader2 className="spin" size={17} />
                  <span>Agents are negotiating now. Each turn is generated by a traveller Cloudflare Agent.</span>
                </div>
              )}
              {visibleNegotiation.length === 0 && busyAction === null && (
                <button
                  className="secondary-action"
                  type="button"
                  onClick={runNegotiation}
                  disabled={shortlistOptions.length === 0 || roomState.participants.length === 0}
                >
                  <Bot size={17} />
                  Replay negotiation
                </button>
              )}
              <div className="vote-buttons">
                {(['yes', 'maybe', 'no'] as const).map((vote) => (
                  <button
                    className={myVote?.vote === vote ? `vote-button ${vote} is-selected` : `vote-button ${vote}`}
                    key={vote}
                    type="button"
                    onClick={() => castVote(vote)}
                    disabled={!selectedActivity || busyAction !== null}
                  >
                    {vote}
                  </button>
                ))}
              </div>
              <button className="secondary-action" type="button" onClick={confirmMe} disabled={busyAction !== null}>
                <Check size={17} />
                Confirm as me
              </button>
              <button className="secondary-action" type="button" onClick={confirmAll} disabled={busyAction !== null || roomState.participants.length === 0}>
                <Check size={17} />
                Confirm all demo humans
              </button>
            </aside>

            <section className="panel stage-panel compact-list-panel">
              <div className="panel-heading">
                <Users size={18} />
                <h2>Travellers</h2>
              </div>
              <div className="participant-list">
                {roomState.participants.map((participant) => (
                  <article className="participant-card" key={participant.email}>
                    <div className="avatar">{participant.name.slice(0, 1)}</div>
                    <div>
                      <strong>{participant.agentName}</strong>
                      <p>EUR {participant.profile.budget} · {participant.profile.socialComfort}</p>
                      <TagRow tags={participant.profile.interests} />
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <section className="panel stage-panel compact-list-panel">
              <div className="panel-heading">
                <Vote size={18} />
                <h2>Votes</h2>
              </div>
              <div className="vote-feed">
                {roomState.votes.length === 0 && <EmptyState title="No votes yet" body="Run live agent negotiation to let each personal agent vote." />}
                {roomState.votes.map((vote) => (
                  <article key={`${vote.email}-${vote.activityId}`}>
                    <strong>{vote.email}</strong>
                    <span className={`pill ${vote.vote}`}>{vote.vote}</span>
                    <p>{vote.reason}</p>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeStep === 'book' && (
          <div className="stage-grid book-stage">
            <section className="panel stage-panel primary-stage-panel">
              <div className="panel-heading">
                <Ticket size={18} />
                <h2>Half-day Itinerary and Booking</h2>
              </div>
              {roomState.finalPlan ? (
                <FinalPlanCard plan={roomState.finalPlan} />
              ) : (
                <EmptyState title="Not finalized" body="Finalize after the agents negotiate the half-day itinerary and humans confirm interest." />
              )}
            </section>
            <aside className="panel stage-panel action-panel">
              <p className="eyebrow">Final state</p>
              <h2>{confirmedCount}/{roomState.participants.length} humans confirmed</h2>
              <StatusRow label="Shared room" value={roomName} />
              <StatusRow label="Viator source" value={roomState.viatorStatus.replace('-', ' ')} />
              <StatusRow label="Viator anchor" value={roomState.finalPlan?.title.replace('Half-day Lisbon plan anchored by ', '') ?? selectedActivity?.title ?? 'None'} />
              <button className="primary-action" type="button" onClick={finalizePlan} disabled={busyAction !== null || roomState.activities.length === 0}>
                {busyAction === 'finalize' ? <Loader2 className="spin" size={17} /> : <Ticket size={17} />}
                Finalize itinerary and unlock Viator
              </button>
            </aside>
          </div>
        )}
      </section>
    </main>
  )
}

function useStoredLogin() {
  const [login, setLoginState] = useState(() => {
    const stored = localStorage.getItem('rendezvous-login')
    if (stored) {
      return JSON.parse(stored) as { email: string; name: string }
    }

    return { email: 'raghav@example.com', name: 'Raghav' }
  })

  const setLogin = (nextLogin: { email: string; name: string }) => {
    setLoginState(nextLogin)
    localStorage.setItem('rendezvous-login', JSON.stringify(nextLogin))
  }

  return [login, setLogin] as const
}

function StatusPill({ label, value }: { label: string; value: string }) {
  return (
    <span className="status-pill">
      <small>{label}</small>
      <strong>{value}</strong>
    </span>
  )
}

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="status-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}

function ActivityCard({
  activity,
  selected,
  selectionIndex,
  disabled,
  onClick,
}: {
  activity: ActivityOption
  selected: boolean
  selectionIndex: number
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button className={selected ? 'activity-card is-selected' : 'activity-card'} type="button" onClick={onClick} disabled={disabled}>
      {selected && <span className="selection-badge">Pick {selectionIndex}</span>}
      {activity.imageUrl && <img alt="" className="activity-image" src={activity.imageUrl} />}
      <div className="row-between">
        <strong>{activity.title}</strong>
        <span>{activity.currency} {activity.price}</span>
      </div>
      <p className="anchor-label">Viator anchor for a half-day group itinerary</p>
      <p>{activity.description}</p>
      <div className="fit-row">
        <span>Fit</span>
        <strong>{activity.fitScore}%</strong>
      </div>
      <div className="fit-meter">
        <span style={{ width: `${activity.fitScore}%` }} />
      </div>
      <TagRow tags={activity.fitReasons.slice(0, 3)} />
    </button>
  )
}

const extraDemoAnchors: ActivityOption[] = [
  {
    id: 'ui-backup-riverside-walk',
    title: 'Riverside History and Snack Walk',
    description: 'A lighter public walk that gives the group a low-pressure option before or after the bookable anchor.',
    price: 18,
    currency: 'EUR',
    duration: '2h',
    rating: '4.5',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 78,
    fitReasons: ['under budget', 'walking', 'food'],
  },
  {
    id: 'ui-backup-alfama-culture',
    title: 'Alfama Music and Culture Route',
    description: 'A culture and music-friendly route for agents whose humans want something more social.',
    price: 26,
    currency: 'EUR',
    duration: '2h 30m',
    rating: '4.6',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 74,
    fitReasons: ['music', 'culture', 'walking'],
  },
  {
    id: 'ui-backup-sintra-palaces',
    title: 'Sintra Palaces Shared Afternoon',
    description: 'A palace-heavy option for the culture-first agents, with public pickup and a fixed return window.',
    price: 35,
    currency: 'EUR',
    duration: '4h',
    rating: '4.7',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 72,
    fitReasons: ['palaces', 'culture', 'public provider'],
  },
  {
    id: 'ui-backup-food-tasting',
    title: 'Baixa Food Tasting Loop',
    description: 'A flexible tasting route that works well as a post-anchor social extension.',
    price: 24,
    currency: 'EUR',
    duration: '2h',
    rating: '4.6',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 76,
    fitReasons: ['food', 'culture', 'under budget'],
  },
  {
    id: 'ui-backup-viewpoints',
    title: 'Sunset Viewpoints Walk',
    description: 'A scenic walking option for agents optimizing for low cost and easy exits.',
    price: 20,
    currency: 'EUR',
    duration: '90m',
    rating: '4.5',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 73,
    fitReasons: ['walking', 'outdoor', 'low-pressure'],
  },
  {
    id: 'ui-backup-fado',
    title: 'Fado Culture Stop',
    description: 'A music-oriented anchor for travellers who want a more social evening plan.',
    price: 32,
    currency: 'EUR',
    duration: '2h',
    rating: '4.7',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 70,
    fitReasons: ['music', 'culture', 'social'],
  },
  {
    id: 'ui-backup-belem',
    title: 'Belem Monuments and Pastry Walk',
    description: 'A monuments-first option with a simple food add-on and public transit route.',
    price: 22,
    currency: 'EUR',
    duration: '2h 30m',
    rating: '4.6',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 69,
    fitReasons: ['culture', 'food', 'walking'],
  },
  {
    id: 'ui-backup-tram-history',
    title: 'Historic Tram Neighborhood Route',
    description: 'A transit-friendly route for agents balancing culture, walking limits, and comfort.',
    price: 27,
    currency: 'EUR',
    duration: '2h',
    rating: '4.4',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 68,
    fitReasons: ['culture', 'transit', 'public route'],
  },
  {
    id: 'ui-backup-market',
    title: 'Market Hall Social Stop',
    description: 'A casual food-market option where agents can keep the group flexible.',
    price: 16,
    currency: 'EUR',
    duration: '90m',
    rating: '4.4',
    productUrl: 'https://www.viator.com/Lisbon/d538-ttd',
    source: 'fallback',
    fitScore: 67,
    fitReasons: ['food', 'social', 'under budget'],
  },
]

function expandRecommendationOptions(options: ActivityOption[]) {
  if (options.length === 0) {
    return []
  }

  const seen = new Set(options.map((option) => option.id))
  const extras = extraDemoAnchors.filter((option) => !seen.has(option.id))
  return [...options, ...extras].slice(0, 12)
}

function getShortlistOptions(options: ActivityOption[], shortlistedActivityIds: string[]) {
  return shortlistedActivityIds
    .map((activityId) => options.find((option) => option.id === activityId))
    .filter((option): option is ActivityOption => Boolean(option))
}

function TagRow({ tags }: { tags: string[] }) {
  return (
    <div className="tag-row">
      {tags.slice(0, 5).map((tag) => (
        <span key={tag}>{tag}</span>
      ))}
    </div>
  )
}

function FinalPlanCard({ plan }: { plan: FinalPlan }) {
  return (
    <div className="final-card">
      <strong>{plan.title}</strong>
      <p>{plan.summary}</p>
      <ol>
        {plan.itinerary.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      <a className="checkout-link" href={plan.checkoutUrl} rel="noreferrer" target="_blank">
        Book Viator anchor
      </a>
    </div>
  )
}

function toggleInterest(
  interest: string,
  profile: TravelProfile,
  setProfile: (profile: TravelProfile) => void,
) {
  const interests = profile.interests.includes(interest)
    ? profile.interests.filter((item) => item !== interest)
    : [...profile.interests, interest]

  setProfile({
    ...profile,
    interests: interests.length > 0 ? interests : profile.interests,
  })
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new Error(message)), timeoutMs)
    }),
  ])
}

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guest'
}

function hydrateProfile(profile: TravelProfile): TravelProfile {
  return {
    ...defaultProfile,
    ...profile,
    questionnaire: {
      ...defaultQuestionnaire,
      ...profile.questionnaire,
    },
  }
}

function hydrateBuddyState(state: TravelBuddyState): TravelBuddyState {
  return {
    ...initialBuddyState,
    ...state,
    recommendations: state.recommendations ?? [],
    profile: state.profile ? hydrateProfile(state.profile) : null,
  }
}

function hydrateRoomState(state: TripRoomState): TripRoomState {
  return {
    ...initialRoomState,
    ...state,
    participants: state.participants ?? [],
    wallPosts: state.wallPosts ?? [],
    negotiation: (state.negotiation ?? []).map((message) => ({
      ...message,
      authorEmail: message.authorEmail ?? '',
      source: message.source ?? 'fallback',
      vote: message.vote ?? 'maybe',
      reason: message.reason ?? '',
    })),
    activities: state.activities ?? [],
    votes: state.votes ?? [],
    confirmations: state.confirmations ?? {},
  }
}

export default App
