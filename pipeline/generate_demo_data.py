"""Generate rich, realistic Bronze-layer Letterboxd demo exports for 4 squad members.

Outputs exact Letterboxd CSV schemas (`diary.csv`, `ratings.csv`, `watched.csv`,
`watchlist.csv`, `reviews.csv`) plus a movie metadata catalog (`movies_catalog.csv`)
representing IMDb/TMDB enrichment.
"""

from __future__ import annotations

import csv
from datetime import date, timedelta
from pathlib import Path
import random

ROOT = Path(__file__).resolve().parent.parent
DEMO_DIR = ROOT / "data" / "bronze" / "demo"

# (title, year, director, genres, country, runtime_min, global_rating, tagline, accent_hex)
MOVIES: list[tuple[str, int, str, str, str, int, float, str, str]] = [
    ("In the Mood for Love", 2000, "Wong Kar-wai", "Drama,Romance", "Hong Kong", 98, 4.4, "Feel the heat, keep the secret.", "#e11d48"),
    ("Chungking Express", 1994, "Wong Kar-wai", "Romance,Comedy,Drama", "Hong Kong", 102, 4.3, "What a difference a day makes.", "#f59e0b"),
    ("Parasite", 2019, "Bong Joon-ho", "Thriller,Drama,Comedy", "South Korea", 132, 4.6, "Act like you own the place.", "#10b981"),
    ("Memories of Murder", 2003, "Bong Joon-ho", "Crime,Thriller,Drama", "South Korea", 131, 4.5, "Based on a true unsolved mystery.", "#64748b"),
    ("Arrival", 2016, "Denis Villeneuve", "Sci-Fi,Drama", "USA", 116, 4.3, "Why are they here?", "#0ea5e9"),
    ("Blade Runner 2049", 2017, "Denis Villeneuve", "Sci-Fi,Thriller", "USA", 164, 4.2, "More human than human.", "#f97316"),
    ("Dune: Part Two", 2024, "Denis Villeneuve", "Sci-Fi,Adventure", "USA", 166, 4.4, "Long live the fighters.", "#eab308"),
    ("Interstellar", 2014, "Christopher Nolan", "Sci-Fi,Adventure,Drama", "USA", 169, 4.4, "Mankind was born on Earth.", "#3b82f6"),
    ("Oppenheimer", 2023, "Christopher Nolan", "Drama,History", "USA", 180, 4.2, "The world forever changes.", "#ea580c"),
    ("Tenet", 2020, "Christopher Nolan", "Action,Sci-Fi,Thriller", "USA", 150, 3.4, "Time runs out.", "#06b6d4"),
    ("Past Lives", 2023, "Celine Song", "Drama,Romance", "USA", 106, 4.2, "Inyeon across lifetimes.", "#8b5cf6"),
    ("Aftersun", 2022, "Charlotte Wells", "Drama", "UK", 102, 4.4, "Memory is a fragile Polaroid.", "#f43f5e"),
    ("Whiplash", 2014, "Damien Chazelle", "Drama,Music", "USA", 106, 4.5, "The road to greatness hurts.", "#f59e0b"),
    ("La La Land", 2016, "Damien Chazelle", "Romance,Music,Drama", "USA", 128, 4.1, "Here's to the fools who dream.", "#a855f7"),
    ("Spirited Away", 2001, "Hayao Miyazaki", "Animation,Fantasy", "Japan", 125, 4.6, "Don't look back.", "#14b8a6"),
    ("Princess Mononoke", 1997, "Hayao Miyazaki", "Animation,Adventure,Fantasy", "Japan", 134, 4.5, "See with eyes unclouded by hate.", "#22c55e"),
    ("Oldboy", 2003, "Park Chan-wook", "Thriller,Mystery,Action", "South Korea", 120, 4.4, "15 years of imprisonment, 5 days of vengeance.", "#dc2626"),
    ("Decision to Leave", 2022, "Park Chan-wook", "Mystery,Romance,Thriller", "South Korea", 138, 4.1, "A detective falls for his prime suspect.", "#0284c7"),
    ("Portrait of a Lady on Fire", 2019, "Celine Sciamma", "Drama,Romance", "France", 122, 4.5, "Do not regret. Remember.", "#fb7185"),
    ("Before Sunrise", 1995, "Richard Linklater", "Romance,Drama", "USA", 101, 4.3, "One night in Vienna.", "#f59e0b"),
    ("Get Out", 2017, "Jordan Peele", "Horror,Thriller,Mystery", "USA", 104, 4.2, "Just because you're invited doesn't mean you're welcome.", "#ef4444"),
    ("Nope", 2022, "Jordan Peele", "Horror,Sci-Fi,Mystery", "USA", 130, 3.8, "What's a bad miracle?", "#6366f1"),
    ("Hereditary", 2018, "Ari Aster", "Horror,Mystery,Drama", "USA", 127, 4.1, "Every family tree hides a secret.", "#991b1b"),
    ("Midsommar", 2019, "Ari Aster", "Horror,Drama,Mystery", "USA", 148, 3.9, "Let the festivities begin.", "#facc15"),
    ("Lady Bird", 2017, "Greta Gerwig", "Comedy,Drama", "USA", 94, 4.0, "Fly away home.", "#ec4899"),
    ("Barbie", 2023, "Greta Gerwig", "Comedy,Fantasy", "USA", 114, 3.8, "She's everything. He's just Ken.", "#f472b6"),
    ("Everything Everywhere All at Once", 2022, "Daniel Kwan", "Sci-Fi,Action,Comedy", "USA", 139, 4.3, "Nothing matters. Everything matters.", "#8b5cf6"),
    ("Spider-Man: Across the Spider-Verse", 2023, "Joaquim Dos Santos", "Animation,Action,Sci-Fi", "USA", 140, 4.5, "One person can't change the universe.", "#e11d48"),
    ("The Batman", 2022, "Matt Reeves", "Action,Crime,Thriller", "USA", 176, 4.0, "Vengeance in the rain.", "#b91c1c"),
    ("Mad Max: Fury Road", 2015, "George Miller", "Action,Sci-Fi,Adventure", "Australia", 120, 4.3, "What a lovely day.", "#ea580c"),
    ("RRR", 2022, "S. S. Rajamouli", "Action,Drama", "India", 187, 4.2, "Rise, Roar, Revolt.", "#f97316"),
    ("Andhadhun", 2018, "Sriram Raghavan", "Thriller,Comedy,Crime", "India", 139, 4.1, "What did the blind pianist see?", "#eab308"),
    ("Tumbbad", 2018, "Rahi Anil Barve", "Horror,Fantasy,Drama", "India", 104, 4.1, "Greed never sleeps.", "#b45309"),
    ("The Lunchbox", 2013, "Ritesh Batra", "Drama,Romance", "India", 104, 4.0, "Sometimes the wrong train takes you to the right station.", "#10b981"),
    ("Drive My Car", 2021, "Ryusuke Hamaguchi", "Drama", "Japan", 179, 4.2, "Grief on an endless highway.", "#dc2626"),
    ("Perfect Days", 2023, "Wim Wenders", "Drama", "Japan", 124, 4.3, "Sunlight through the leaves.", "#22c55e"),
    ("Your Name.", 2016, "Makoto Shinkai", "Animation,Romance,Fantasy", "Japan", 106, 4.2, "Searching across time.", "#38bdf8"),
    ("A Separation", 2011, "Asghar Farhadi", "Drama,Mystery", "Iran", 123, 4.4, "Every truth has two sides.", "#64748b"),
    ("Anatomy of a Fall", 2023, "Justine Triet", "Thriller,Drama,Mystery", "France", 151, 4.2, "Did she push him?", "#0ea5e9"),
    ("La Haine", 1995, "Mathieu Kassovitz", "Drama,Crime", "France", 98, 4.4, "So far, so good.", "#94a3b8"),
    ("Eternal Sunshine of the Spotless Mind", 2004, "Michel Gondry", "Romance,Sci-Fi,Drama", "USA", 108, 4.3, "Blessed are the forgetful.", "#3b82f6"),
    ("Moonlight", 2016, "Barry Jenkins", "Drama", "USA", 111, 4.3, "In moonlight, black boys look blue.", "#6366f1"),
    ("The Social Network", 2010, "David Fincher", "Drama,History", "USA", 120, 4.1, "You don't get to 500 million friends without making a few enemies.", "#1d4ed8"),
    ("Gone Girl", 2014, "David Fincher", "Thriller,Mystery,Drama", "USA", 149, 4.1, "You don't know what you've got till it's gone.", "#475569"),
    ("Zodiac", 2007, "David Fincher", "Crime,Mystery,Thriller", "USA", 157, 4.2, "There's more than one way to lose your life to a killer.", "#ca8a04"),
    ("The Holdovers", 2023, "Alexander Payne", "Comedy,Drama", "USA", 133, 4.2, "Three lonely souls at Christmas.", "#16a34a"),
    ("Challengers", 2024, "Luca Guadagnino", "Drama,Romance,Sport", "USA", 131, 3.9, "Her game. Their rules.", "#84cc16"),
    ("Talk to Me", 2022, "Danny Philippou", "Horror,Thriller", "Australia", 95, 3.7, "Let me in.", "#a855f7"),
    ("Saltburn", 2023, "Emerald Fennell", "Thriller,Drama,Comedy", "UK", 131, 3.4, "We're all about to lose our minds.", "#be123c"),
    ("The Menu", 2022, "Mark Mylod", "Thriller,Comedy,Horror", "USA", 107, 3.7, "Painstakingly prepared.", "#eab308"),
    ("Poor Things", 2023, "Yorgos Lanthimos", "Sci-Fi,Comedy,Drama", "UK", 141, 4.0, "She is discovering the world.", "#06b6d4"),
    ("Knives Out", 2019, "Rian Johnson", "Mystery,Comedy,Crime", "USA", 130, 4.1, "Hell, any of them could have done it.", "#d97706"),
    ("The Banshees of Inisherin", 2022, "Martin McDonagh", "Drama,Comedy", "Ireland", 114, 4.1, "Everything was fine yesterday.", "#15803d"),
    ("2001: A Space Odyssey", 1968, "Stanley Kubrick", "Sci-Fi,Mystery", "UK", 149, 4.3, "An epic drama of adventure and exploration.", "#334155"),
    ("Singin' in the Rain", 1952, "Gene Kelly", "Comedy,Music,Romance", "USA", 103, 4.3, "What a glorious feeling!", "#eab308"),
    ("The Godfather", 1972, "Francis Ford Coppola", "Crime,Drama", "USA", 175, 4.6, "An offer you can't refuse.", "#D9541E"),
    ("Pulp Fiction", 1994, "Quentin Tarantino", "Crime,Drama", "USA", 154, 4.4, "Just because you are a character doesn't mean you have character.", "#D9541E"),
    ("The Dark Knight", 2008, "Christopher Nolan", "Action,Crime,Drama", "USA", 152, 4.5, "Why so serious?", "#111111"),
    ("Inception", 2010, "Christopher Nolan", "Action,Sci-Fi,Thriller", "USA", 148, 4.2, "Your mind is the scene of the crime.", "#D9541E"),
    ("Fight Club", 1999, "David Fincher", "Drama,Thriller", "USA", 139, 4.3, "Mischief. Mayhem. Soap.", "#D9541E"),
    ("Goodfellas", 1990, "Martin Scorsese", "Crime,Drama", "USA", 145, 4.5, "Three decades of life in the mafia.", "#111111"),
    ("The Shawshank Redemption", 1994, "Frank Darabont", "Drama", "USA", 142, 4.6, "Fear can hold you prisoner. Hope can set you free.", "#D9541E"),
    ("Se7en", 1995, "David Fincher", "Crime,Mystery,Thriller", "USA", 127, 4.3, "Seven deadly sins. Seven ways to die.", "#111111"),
    ("Memento", 2000, "Christopher Nolan", "Mystery,Thriller", "USA", 113, 4.2, "Some memories are best forgotten.", "#D9541E"),
    ("The Truman Show", 1998, "Peter Weir", "Comedy,Drama,Sci-Fi", "USA", 103, 4.3, "On the air. Unaware.", "#D9541E"),
    ("12 Angry Men", 1957, "Sidney Lumet", "Drama,Crime", "USA", 96, 4.6, "Life is in their hands. Death is on their minds.", "#111111"),
    ("The Shining", 1980, "Stanley Kubrick", "Horror,Mystery", "USA", 146, 4.3, "All work and no play makes Jack a dull boy.", "#D9541E"),
    ("No Country for Old Men", 2007, "Joel Coen", "Crime,Drama,Thriller", "USA", 122, 4.4, "There are no clean getaways.", "#111111"),
    ("There Will Be Blood", 2007, "Paul Thomas Anderson", "Drama", "USA", 158, 4.4, "There will be greed.", "#D9541E"),
    ("Taxi Driver", 1976, "Martin Scorsese", "Crime,Drama", "USA", 114, 4.3, "On every street in every city, there's a nobody who dreams of being a somebody.", "#111111"),
    ("Spider-Man: Into the Spider-Verse", 2018, "Bob Persichetti", "Animation,Action,Adventure", "USA", 117, 4.5, "More than one wears the mask.", "#D9541E"),
    ("Coco", 2017, "Lee Unkrich", "Animation,Family,Music", "USA", 105, 4.2, "The celebration of a lifetime.", "#D9541E"),
    ("WALL-E", 2008, "Andrew Stanton", "Animation,Sci-Fi,Family", "USA", 98, 4.3, "After 700 years of doing what he was built for, he'll discover what he was meant for.", "#111111"),
    ("The Grand Budapest Hotel", 2014, "Wes Anderson", "Comedy,Drama", "USA", 99, 4.2, "A perfect holiday without leaving home.", "#D9541E"),
    ("Nightcrawler", 2014, "Dan Gilroy", "Crime,Drama,Thriller", "USA", 117, 4.0, "The city shines brightest at night.", "#111111"),
    ("Prisoners", 2013, "Denis Villeneuve", "Crime,Drama,Mystery", "USA", 153, 4.1, "Every moment matters.", "#111111"),
    ("Sicario", 2015, "Denis Villeneuve", "Action,Crime,Thriller", "USA", 121, 4.1, "Nothing will make sense to your American ears.", "#D9541E"),
    ("Uncut Gems", 2019, "Josh Safdie", "Crime,Drama,Thriller", "USA", 135, 4.0, "This is how I win.", "#D9541E"),
    ("Amélie", 2001, "Jean-Pierre Jeunet", "Comedy,Romance", "France", 122, 4.2, "She'll change your life.", "#D9541E"),
    ("City of God", 2002, "Fernando Meirelles", "Crime,Drama", "Brazil", 130, 4.5, "If you run, the beast catches you; if you stay, the beast eats you.", "#111111"),
    ("Cinema Paradiso", 1988, "Giuseppe Tornatore", "Drama,Romance", "Italy", 155, 4.4, "A celebration of youth, friendship, and the everlasting magic of the movies.", "#D9541E"),
    ("Grave of the Fireflies", 1988, "Isao Takahata", "Animation,Drama", "Japan", 89, 4.5, "4 September 1945. That was the night I died.", "#111111"),
    ("3 Idiots", 2009, "Rajkumar Hirani", "Comedy,Drama", "India", 170, 4.2, "Don't chase success, chase excellence.", "#D9541E"),
    ("Dil Chahta Hai", 2001, "Farhan Akhtar", "Comedy,Drama,Romance", "India", 183, 4.1, "Three friends, one unforgettable summer.", "#D9541E"),
    ("Dune", 2021, "Denis Villeneuve", "Sci-Fi,Adventure", "USA", 155, 4.0, "Beyond fear, destiny awaits.", "#D9541E"),
]

USER_PROFILES = {
    "arjun": {
        "display_name": "Arjun",
        "avatar_emoji": "🎞️",
        "bio": "35mm purist, Sci-Fi & Neo-Noir snob. Watches first, judges harshly.",
        "bias": -0.55,
        "fav_directors": {"Wong Kar-wai", "Denis Villeneuve", "Bong Joon-ho", "David Fincher"},
        "fav_genres": {"Sci-Fi", "Mystery", "Crime"},
        "dislike_genres": {"Comedy", "Fantasy"},
    },
    "maya": {
        "display_name": "Maya",
        "avatar_emoji": "🌙",
        "bio": "World cinema explorer & comfort rewatcher. Trust her crying-movie picks.",
        "bias": 0.05,
        "fav_directors": {"Hayao Miyazaki", "Celine Sciamma", "Celine Song", "Wim Wenders"},
        "fav_genres": {"Romance", "Drama", "Animation"},
        "dislike_genres": {"Horror"},
    },
    "kabir": {
        "display_name": "Kabir",
        "avatar_emoji": "🍿",
        "bio": "IMAX hypebeast. If the sound design shakes the floor, it gets 5 stars.",
        "bias": 0.45,
        "fav_directors": {"Christopher Nolan", "S. S. Rajamouli", "George Miller", "Rian Johnson"},
        "fav_genres": {"Action", "Thriller", "Adventure"},
        "dislike_genres": set(),
    },
    "zoya": {
        "display_name": "Zoya",
        "avatar_emoji": "🕯️",
        "bio": "Midnight A24 & psychological horror regular. Has 400 unwatched films.",
        "bias": -0.15,
        "fav_directors": {"Ari Aster", "Jordan Peele", "Park Chan-wook", "Charlotte Wells"},
        "fav_genres": {"Horror", "Thriller", "Drama"},
        "dislike_genres": {"Sport"},
    },
}

# Explicit signature watches to guarantee dramatic disagreements, influence chains, and witty reviews
SIGNATURE_LOGS = [
    # Influence chain 1: Arjun watches Memories of Murder first -> Maya & Kabir follow within days
    ("arjun", "Memories of Murder", "2026-02-04", 5.0, False, "The final stare into the camera still wrecks me. Absolute masterclass in tension."),
    ("maya", "Memories of Murder", "2026-02-09", 4.5, False, "Arjun wouldn't shut up about this and honestly he was right. Rainy perfection."),
    ("kabir", "Memories of Murder", "2026-02-14", 4.5, False, "Dropkick scene alone deserves half a star extra. Peak Bong."),
    # Influence chain 2: Arjun watches Decision to Leave -> Zoya & Maya follow
    ("arjun", "Decision to Leave", "2026-03-10", 4.5, False, "Editing smoother than silk. Best phone-texting romance ever filmed."),
    ("zoya", "Decision to Leave", "2026-03-16", 4.0, False, "Watched after Arjun's rant. That mountain ending broke something in me."),
    ("maya", "Decision to Leave", "2026-03-22", 4.5, False, "Every frame feels like a painting dissolving into ocean mist."),
    # Influence chain 3: Zoya starts Hereditary -> Kabir & Arjun follow
    ("zoya", "Hereditary", "2026-04-03", 5.0, True, "Third rewatch and the dinner table monologue still gives me chills."),
    ("kabir", "Hereditary", "2026-04-08", 4.0, False, "I slept with the hallway light on. Thanks Zoya."),
    ("arjun", "Hereditary", "2026-04-15", 4.0, False, "Toni Collette was robbed of every trophy on Earth."),
    # Influence chain 4: Maya watches Past Lives -> Arjun & Zoya follow
    ("maya", "Past Lives", "2026-05-02", 5.0, True, "Sobbing in silence for 20 minutes after the credits rolled."),
    ("zoya", "Past Lives", "2026-05-07", 4.5, False, "The quietest heartbreak of the decade."),
    ("arjun", "Past Lives", "2026-05-13", 4.0, False, "Subtle, restrained, no cheap melodrama. Respect."),
    # Influence chain 5: Kabir watches RRR -> everyone joins
    ("kabir", "RRR", "2026-06-01", 5.0, True, "Cinema peaked when a man threw a leopard at another man. Zero notes."),
    ("maya", "RRR", "2026-06-06", 4.5, False, "Went in skeptical, left wanting to dance on a bridge."),
    ("zoya", "RRR", "2026-06-11", 4.0, False, "Pure maximalist joy. Needed this after three bleak A24 movies."),
    # Spicy Disagreements!
    ("kabir", "Tenet", "2026-07-04", 5.0, True, "I understood 12% of the plot and loved 100% of the bassline."),
    ("arjun", "Tenet", "2026-07-05", 1.5, False, "Dialogue mixed inside a blender while people explain inversion in reverse."),
    ("zoya", "Tenet", "2026-07-12", 2.0, False, "Gorgeous suits, zero human emotions."),
    ("arjun", "Saltburn", "2026-08-03", 1.5, False, "Shock value pretending to be class commentary."),
    ("kabir", "Saltburn", "2026-08-04", 4.5, False, "Unhinged, chaotic, kept the whole group chat yelling for two hours."),
    ("maya", "Saltburn", "2026-08-09", 2.5, False, "Amazing cinematography wasted on Tumblr edge."),
    ("kabir", "2001: A Space Odyssey", "2026-08-20", 2.0, False, "Sorry film Twitter, 25 minutes of slow docking put me straight to sleep."),
    ("arjun", "2001: A Space Odyssey", "2026-08-21", 5.0, True, "Every modern sci-fi director owes rent to Stanley Kubrick."),
    ("maya", "Barbie", "2026-09-02", 4.5, False, "Pink joy with a surprisingly sharp existential punch."),
    ("arjun", "Barbie", "2026-09-04", 2.0, False, "Felt like a 2-hour corporate TED talk in hot pink."),
    ("zoya", "Barbie", "2026-09-05", 4.0, False, "Ryan Gosling carried the entire comedy weight class."),
    ("zoya", "Midsommar", "2026-09-18", 5.0, True, "Brightest daylight horror ever made. Breakup therapy in floral crowns."),
    ("maya", "Midsommar", "2026-09-20", 1.5, False, "Never letting Zoya pick a 'summer vibes' movie ever again."),
    ("arjun", "In the Mood for Love", "2026-10-03", 5.0, True, "Slow-motion rain, red curtains, and unspoken longing. Peak cinema."),
    ("kabir", "In the Mood for Love", "2026-10-07", 2.5, False, "They walked past each other on stairs for 90 minutes. Very pretty though."),
    ("maya", "In the Mood for Love", "2026-10-09", 5.0, True, "Every glance carries an entire novel."),
    ("kabir", "Challengers", "2026-10-22", 5.0, False, "Trent Reznor turned a tennis match into an Olympic rave."),
    ("zoya", "Challengers", "2026-10-24", 4.5, False, "Toxic triangle perfection. That final freeze-frame!"),
    ("arjun", "Challengers", "2026-10-27", 3.5, False, "Electric editing, slightly messy third act."),
    ("zoya", "Anatomy of a Fall", "2026-11-04", 5.0, False, "An absolute masterclass in courtroom tension and domestic ambiguity. Every single dialogue beat feels razor-sharp, Sandra Hüller commands the room without ever raising her voice unnecessarily, and the way Justine Triet uses the dog, the audio recording, and that cold snowy isolation turns a procedural mystery into an unforgettable portrait of a marriage fracturing in real time. Easily one of the smartest scripts of the decade."),
    # Batch-log simulation for kabir (6 films logged on the exact same backlog cleanup day)
    ("kabir", "Mad Max: Fury Road", "2026-11-12", 5.0, True, "Two hours of pure adrenaline and chrome."),
    ("kabir", "Knives Out", "2026-11-12", 4.5, False, "Cozy sweater mystery done right."),
    ("kabir", "Get Out", "2026-11-12", 4.5, False, "Still one of the sharpest thrillers ever."),
    ("kabir", "Whiplash", "2026-11-12", 5.0, True, "Sweating just watching the final solo."),
    ("kabir", "The Social Network", "2026-11-12", 4.5, False, "Sorkin dialogue hits like an action movie."),
    ("kabir", "The Batman", "2026-11-12", 4.0, False, "Rain, nirvana, and car chases."),
]

WITTY_REVIEWS = [
    "Watched this at 2 AM with cold tea and zero regrets.",
    "Honestly changed my brain chemistry for at least 48 hours.",
    "Great pacing, immaculate soundtrack, terrible life choices by every character.",
    "Would immediately rewatch just for that third-act needle drop.",
    "Solid craft, though 20 minutes shorter would have made it lethal.",
    "Put this in a museum and lock the doors.",
    "Not perfect, yet I haven't stopped thinking about the ending.",
    "Peak Friday night cinema with the lights completely off.",
]


def snap_half_star(val: float) -> float:
    clamped = max(0.5, min(5.0, val))
    return round(clamped * 2) / 2


def letterboxd_uri(title: str, year: int) -> str:
    slug = (
        title.lower()
        .replace(":", "")
        .replace(".", "")
        .replace("'", "")
        .replace(" ", "-")
    )
    return f"https://boxd.it/{abs(hash((slug, year))) % 900000 + 100000}"


def generate() -> None:
    rng = random.Random(42)
    DEMO_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Write movies_catalog.csv (simulates IMDb + TMDB enrichment dataset)
    catalog_path = DEMO_DIR / "movies_catalog.csv"
    movie_map = {m[0]: m for m in MOVIES}
    with catalog_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "Title", "Year", "Director", "Genres", "Country",
            "RuntimeMin", "GlobalRating", "Tagline", "AccentHex",
        ])
        for m in MOVIES:
            writer.writerow(m)

    # 2. Build each friend's diary, ratings, reviews, watched, watchlist
    users_root = DEMO_DIR / "users"
    for username, profile in USER_PROFILES.items():
        udir = users_root / username
        udir.mkdir(parents=True, exist_ok=True)

        entries: dict[str, dict] = {}

        # Add signature logs first
        for u, title, wdate, rating, rewatch, review in SIGNATURE_LOGS:
            if u != username:
                continue
            m = movie_map[title]
            entries[title] = {
                "Date": wdate,
                "Name": title,
                "Year": m[1],
                "Letterboxd URI": letterboxd_uri(title, m[1]),
                "Rating": rating,
                "Rewatch": "Yes" if rewatch else "",
                "Tags": "squad-night" if rng.random() < 0.3 else "",
                "Watched Date": wdate,
                "Review": review,
            }

        # Fill 26-34 additional realistic watches across 2026
        remaining = [m for m in MOVIES if m[0] not in entries]
        rng.shuffle(remaining)
        target_extra = rng.randint(24, 30)
        start_dt = date(2026, 1, 3)

        for m in remaining[:target_extra]:
            title, year, director, genres, country, runtime, global_r, _, _ = m
            gset = set(genres.split(","))
            score = global_r + profile["bias"] + rng.uniform(-0.6, 0.6)
            if director in profile["fav_directors"]:
                score += 0.55
            if gset & profile["fav_genres"]:
                score += 0.3
            if gset & profile["dislike_genres"]:
                score -= 0.45
            if runtime > 155 and username in {"kabir", "arjun"} and "Sci-Fi" in gset:
                score += 0.2
            elif runtime > 160 and username == "zoya":
                score -= 0.25

            rating = snap_half_star(score)
            wdate = (start_dt + timedelta(days=rng.randint(0, 325))).isoformat()
            rewatch = rng.random() < 0.14
            review = rng.choice(WITTY_REVIEWS) if rng.random() < 0.42 else ""
            entries[title] = {
                "Date": wdate,
                "Name": title,
                "Year": year,
                "Letterboxd URI": letterboxd_uri(title, year),
                "Rating": rating,
                "Rewatch": "Yes" if rewatch else "",
                "Tags": "late-night" if username == "zoya" and rng.random() < 0.4 else "",
                "Watched Date": wdate,
                "Review": review,
            }

        # Watchlist: 10-14 unwatched movies (with intentional overlaps for Movie Night Picker!)
        unwatched = [m for m in MOVIES if m[0] not in entries]
        rng.shuffle(unwatched)
        watchlist_movies = unwatched[: rng.randint(10, 14)]

        sorted_entries = sorted(entries.values(), key=lambda x: x["Watched Date"])

        # diary.csv
        with (udir / "diary.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"])
            for row in sorted_entries:
                w.writerow([row["Date"], row["Name"], row["Year"], row["Letterboxd URI"], row["Rating"], row["Rewatch"], row["Tags"], row["Watched Date"]])

        # ratings.csv
        with (udir / "ratings.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating"])
            for row in sorted_entries:
                w.writerow([row["Date"], row["Name"], row["Year"], row["Letterboxd URI"], row["Rating"]])

        # watched.csv
        with (udir / "watched.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Date", "Name", "Year", "Letterboxd URI"])
            for row in sorted_entries:
                w.writerow([row["Date"], row["Name"], row["Year"], row["Letterboxd URI"]])

        # reviews.csv
        with (udir / "reviews.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Review", "Tags", "Watched Date"])
            for row in sorted_entries:
                if row["Review"]:
                    w.writerow([row["Date"], row["Name"], row["Year"], row["Letterboxd URI"], row["Rating"], row["Rewatch"], row["Review"], row["Tags"], row["Watched Date"]])

        # watchlist.csv
        with (udir / "watchlist.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Date", "Name", "Year", "Letterboxd URI"])
            for idx, m in enumerate(watchlist_movies):
                added = (date(2026, 1, 10) + timedelta(days=idx * 18)).isoformat()
                w.writerow([added, m[0], m[1], letterboxd_uri(m[0], m[1])])

    print(f"Generated demo Bronze Letterboxd exports for {len(USER_PROFILES)} friends in {DEMO_DIR}")


if __name__ == "__main__":
    generate()
