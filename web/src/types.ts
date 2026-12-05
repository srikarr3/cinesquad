export interface UserStat {
  user_id: string
  display_name: string
  avatar: string
  color: string
  bio: string
  total_watches: number
  unique_films: number
  rewatch_count: number
  rewatch_pct: number
  avg_rating: number
  harshness_index: number
  rating_stddev: number
  total_minutes: number
  countries_count: number
  five_star_count: number
  review_count: number
  favorite_genre: string
  favorite_decade: string
  runtime_sweet_spot: string
  secret_darling_director: string
  darling_gap: number
  archetype: string
}

export interface TasteSimilarity {
  user_a: string
  user_b: string
  shared_count: number
  similarity_pct: number
  biggest_love_title: string
  biggest_beef_title: string
  biggest_beef_gap: number
}

export interface InfluenceEdge {
  influencer_id: string
  follower_id: string
  influenced_count: number
  avg_lag_days: number
  sample_titles: string
}

export interface DisagreementTake {
  user_id: string
  rating: number
  review_text: string
  watched_date: string
}

export interface SpicyDisagreement {
  movie_key: string
  title: string
  year: number
  director: string
  primary_genre: string
  accent_hex: string
  watcher_count: number
  rating_spread: number
  squad_avg: number
  global_rating: number
  takes: DisagreementTake[]
}

export interface MovieNightPick {
  movie_key: string
  title: string
  year: number
  director: string
  genres: string
  country: string
  runtime_min: number
  global_rating: number
  letterboxd_rating?: number
  tagline: string
  accent_hex: string
  watchlist_users: string[]
  unwatched_users: string[]
  per_user_fit: Record<string, number>
  compromise_score: number
  reason: string
}

export interface MonthlyVibe {
  watch_month: string
  user_id: string
  watches: number
  avg_rating: number
}

export interface WatchEntry {
  user_id: string
  movie_key: string
  title: string
  year: number
  decade: string
  director: string
  genres: string
  primary_genre: string
  country: string
  runtime_min: number
  global_rating: number
  letterboxd_rating?: number
  tagline: string
  accent_hex: string
  watched_date: string
  watch_month: string
  rating: number | null
  z_score_rating: number | null
  rating_vs_global: number | null
  rewatch: boolean
  tags: string
  review_text: string
  letterboxd_uri: string
  is_batch_log?: boolean
}

export interface MovieDim {
  movie_key: string
  title: string
  year: number
  decade: string
  director: string
  genres: string
  primary_genre: string
  country: string
  runtime_min: number
  global_rating: number
  letterboxd_rating?: number
  tagline: string
  accent_hex: string
}

export interface GuessRatingRound {
  id: string
  user_id: string
  title: string
  year: number
  director: string
  genres: string
  runtime_min: number
  global_rating: number
  letterboxd_rating?: number
  tagline: string
  accent_hex: string
  actual_rating: number
  hint: string
}

export interface ReviewRoastRound {
  id: string
  actual_user_id: string
  title: string
  year: number
  rating: number | null
  review_text: string
  accent_hex: string
}

export interface SoloImdbSplit {
  movie_key: string
  title: string
  year: number
  director: string
  primary_genre: string
  user_rating: number
  global_rating: number
  gap: number
  review_text: string
}

export interface SoloImdbSummary {
  user_id: string
  matched_count: number
  agreement_pct: number
  letterboxd_agreement_pct?: number
  avg_user_rating: number
  avg_imdb_rating: number
  avg_letterboxd_rating?: number
  splits: SoloImdbSplit[]
  letterboxd_splits?: SoloImdbSplit[]
}

export interface UserCrowdAlignment {
  user_id: string
  display_name: string
  avatar: string
  matched_count: number
  avg_user: number
  avg_imdb: number
  avg_letterboxd: number
  imdb_match_pct: number
  letterboxd_match_pct: number
  leans_toward: 'Letterboxd' | 'IMDb' | 'Balanced'
}

export interface CrowdBenchmarkSummary {
  matched_count: number
  total_rated: number
  avg_squad_rating: number
  avg_imdb_rating: number
  avg_letterboxd_rating: number
  imdb_match_pct: number
  letterboxd_match_pct: number
  leans_toward: 'Letterboxd' | 'IMDb' | 'Balanced'
  per_user: UserCrowdAlignment[]
}

export interface SquadLakehouse {
  meta: {
    mode: string
    generated_at: string
    squad_name: string
  }
  user_stats: UserStat[]
  taste_similarity: TasteSimilarity[]
  influence_graph: InfluenceEdge[]
  spicy_disagreements: SpicyDisagreement[]
  movie_night_picks: MovieNightPick[]
  monthly_vibe: MonthlyVibe[]
  recent_watches: WatchEntry[]
  all_watches: WatchEntry[]
  movies: MovieDim[]
  solo_imdb?: SoloImdbSummary | null
  crowd_benchmark?: CrowdBenchmarkSummary | null
  games: {
    guess_rating: GuessRatingRound[]
    review_roast: ReviewRoastRound[]
  }
}

export interface LakehouseTableMetric {
  layer: string
  table: string
  path: string
  rows: number
  size_kb: number
}

export interface SqlShowcaseItem {
  title: string
  description: string
  sql: string
}

export interface PipelineMetrics {
  mode: string
  generated_at: string
  squad_size: number
  total_watches: number
  total_watchlist_items: number
  total_movies: number
  catalog_match_pct: number
  lakehouse_tables: LakehouseTableMetric[]
  sql_showcase: SqlShowcaseItem[]
}
