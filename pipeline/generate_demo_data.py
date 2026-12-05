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
    ("The Godfather Part II", 1974, "Francis Ford Coppola", "Crime,Drama", "USA", 202, 4.5, "All the power on earth can't change destiny.", "#111111"),
    ("The Matrix", 1999, "Lana Wachowski", "Action,Sci-Fi", "USA", 136, 4.3, "Welcome to the Real World.", "#111111"),
    ("Forrest Gump", 1994, "Robert Zemeckis", "Drama,Romance", "USA", 142, 4.4, "Life is like a box of chocolates.", "#D9541E"),
    ("Good Will Hunting", 1997, "Gus Van Sant", "Drama,Romance", "USA", 126, 4.2, "Some people can never believe in themselves, until someone believes in them.", "#D9541E"),
    ("Schindler's List", 1993, "Steven Spielberg", "Drama,History", "USA", 195, 4.5, "Whoever saves one life, saves the world entire.", "#111111"),
    ("The Lord of the Rings: The Fellowship of the Ring", 2001, "Peter Jackson", "Adventure,Fantasy,Action", "New Zealand", 178, 4.4, "One ring to rule them all.", "#D9541E"),
    ("The Lord of the Rings: The Return of the King", 2003, "Peter Jackson", "Adventure,Fantasy,Action", "New Zealand", 201, 4.5, "The eye of the enemy is moving.", "#111111"),
    ("The Silence of the Lambs", 1991, "Jonathan Demme", "Crime,Drama,Thriller", "USA", 118, 4.3, "To enter the mind of a killer she must challenge the mind of a madman.", "#111111"),
    ("Alien", 1979, "Ridley Scott", "Horror,Sci-Fi", "UK", 117, 4.3, "In space no one can hear you scream.", "#111111"),
    ("The Thing", 1982, "John Carpenter", "Horror,Mystery,Sci-Fi", "USA", 109, 4.2, "Man is the warmest place to hide.", "#D9541E"),
    ("Blade Runner", 1982, "Ridley Scott", "Sci-Fi,Drama,Thriller", "USA", 117, 4.1, "Man has made his match... now it's his problem.", "#111111"),
    ("Psycho", 1960, "Alfred Hitchcock", "Horror,Mystery,Thriller", "USA", 109, 4.3, "The master of suspense moves his cameras into the icy blackness of the unexplored!", "#111111"),
    ("Rear Window", 1954, "Alfred Hitchcock", "Mystery,Thriller", "USA", 112, 4.3, "It only takes one witness to spoil the perfect crime.", "#D9541E"),
    ("Vertigo", 1958, "Alfred Hitchcock", "Mystery,Romance,Thriller", "USA", 128, 4.2, "Alfred Hitchcock engulfs you in a whirlpool of terror and tension!", "#D9541E"),
    ("Seven Samurai", 1954, "Akira Kurosawa", "Action,Drama", "Japan", 207, 4.4, "The mighty warriors who became the seven national heroes of a small town.", "#111111"),
    ("Harakiri", 1962, "Masaki Kobayashi", "Action,Drama,History", "Japan", 133, 4.4, "The world has never understood the honor of the Samurai.", "#111111"),
    ("Come and See", 1985, "Elem Klimov", "Drama,War", "USSR", 142, 4.4, "The journey through hell.", "#111111"),
    ("Fallen Angels", 1995, "Wong Kar-wai", "Crime,Drama,Romance", "Hong Kong", 99, 4.1, "Who will be the last one I kiss tonight?", "#D9541E"),
    ("Happy Together", 1997, "Wong Kar-wai", "Drama,Romance", "Hong Kong", 96, 4.1, "Let's start over.", "#D9541E"),
    ("Incendies", 2010, "Denis Villeneuve", "Drama,Mystery,War", "Canada", 131, 4.2, "The search began at the opening of their mother's will.", "#111111"),
    ("The Prestige", 2006, "Christopher Nolan", "Drama,Mystery,Sci-Fi", "USA", 130, 4.3, "Are you watching closely?", "#111111"),
    ("Shutter Island", 2010, "Martin Scorsese", "Mystery,Thriller", "USA", 138, 4.1, "Some places never let you go.", "#111111"),
    ("The Wolf of Wall Street", 2013, "Martin Scorsese", "Crime,Drama,Comedy", "USA", 180, 4.1, "Earn. Spend. Party.", "#D9541E"),
    ("Heat", 1995, "Michael Mann", "Action,Crime,Drama", "USA", 170, 4.2, "A Los Angeles crime saga.", "#111111"),
    ("Drive", 2011, "Nicolas Winding Refn", "Drama,Thriller,Crime", "USA", 100, 3.9, "There are no clean getaways.", "#D9541E"),
    ("Mulholland Drive", 2001, "David Lynch", "Thriller,Drama,Mystery", "USA", 147, 4.1, "An actress longing to be great. A search for love and identity.", "#111111"),
    ("Lost in Translation", 2003, "Sofia Coppola", "Drama,Romance", "USA", 102, 3.9, "Everyone wants to be found.", "#D9541E"),
    ("Before Sunset", 2004, "Richard Linklater", "Drama,Romance", "USA", 80, 4.2, "What if you had a second chance with the one that got away?", "#D9541E"),
    ("Before Midnight", 2013, "Richard Linklater", "Drama,Romance", "USA", 109, 4.0, "Everything's better in Greece.", "#D9541E"),
    ("Her", 2013, "Spike Jonze", "Romance,Sci-Fi,Drama", "USA", 126, 4.1, "A Spike Jonze love story.", "#D9541E"),
    ("Ex Machina", 2014, "Alex Garland", "Drama,Sci-Fi,Thriller", "UK", 108, 3.9, "There is nothing more human than the will to survive.", "#111111"),
    ("Little Women", 2019, "Greta Gerwig", "Drama,Romance", "USA", 135, 4.1, "Own your story.", "#D9541E"),
    ("Marriage Story", 2019, "Noah Baumbach", "Drama", "USA", 137, 4.0, "Where there's a love, there's a way.", "#111111"),
    ("Manchester by the Sea", 2016, "Kenneth Lonergan", "Drama", "USA", 137, 4.0, "A story of family and memory.", "#111111"),
    ("Call Me by Your Name", 2017, "Luca Guadagnino", "Romance,Drama", "Italy", 132, 4.0, "Is it better to speak or to die?", "#D9541E"),
    ("The Witch", 2015, "Robert Eggers", "Drama,Horror,Mystery", "USA", 92, 3.8, "A New-England folktale.", "#111111"),
    ("The Lighthouse", 2019, "Robert Eggers", "Drama,Fantasy,Horror", "USA", 109, 3.9, "There is enchantment in the light.", "#111111"),
    ("Jaws", 1975, "Steven Spielberg", "Adventure,Thriller", "USA", 124, 4.1, "Don't go in the water.", "#111111"),
    ("Jurassic Park", 1993, "Steven Spielberg", "Adventure,Sci-Fi,Thriller", "USA", 127, 4.1, "An adventure 65 million years in the making.", "#D9541E"),
    ("Back to the Future", 1985, "Robert Zemeckis", "Adventure,Comedy,Sci-Fi", "USA", 116, 4.3, "He's the only kid ever to get into trouble before he was born.", "#D9541E"),
    ("Gladiator", 2000, "Ridley Scott", "Action,Adventure,Drama", "USA", 155, 4.3, "A hero will rise.", "#111111"),
    ("Ratatouille", 2007, "Brad Bird", "Animation,Comedy,Family", "USA", 111, 4.1, "He's dying to become a chef.", "#D9541E"),
    ("The Incredibles", 2004, "Brad Bird", "Action,Adventure,Animation", "USA", 115, 4.1, "No gut, no glory.", "#D9541E"),
    ("Up", 2009, "Pete Docter", "Animation,Adventure,Comedy", "USA", 96, 4.2, "Fly up to adventure.", "#D9541E"),
    ("Inside Out", 2015, "Pete Docter", "Animation,Adventure,Comedy", "USA", 95, 4.1, "Meet the little voices inside your head.", "#D9541E"),
    ("Toy Story", 1995, "John Lasseter", "Animation,Adventure,Comedy", "USA", 81, 4.2, "The adventure takes off when toys come to life.", "#D9541E"),
    ("Howl's Moving Castle", 2004, "Hayao Miyazaki", "Animation,Fantasy,Adventure", "Japan", 119, 4.2, "A heart's a heavy burden.", "#D9541E"),
    ("My Neighbor Totoro", 1988, "Hayao Miyazaki", "Animation,Family,Fantasy", "Japan", 86, 4.2, "A spirit of the forest.", "#D9541E"),
    ("Akira", 1988, "Katsuhiro Otomo", "Animation,Action,Sci-Fi", "Japan", 124, 4.1, "Neo-Tokyo is about to E.X.P.L.O.D.E.", "#D9541E"),
    ("Perfect Blue", 1997, "Satoshi Kon", "Animation,Horror,Mystery", "Japan", 81, 4.2, "The color of illusion is blue.", "#111111"),
    ("Gangs of Wasseypur", 2012, "Anurag Kashyap", "Action,Crime,Drama", "India", 321, 4.2, "Hunterwali revenge across generations.", "#111111"),
    ("Swades", 2004, "Ashutosh Gowariker", "Drama", "India", 189, 4.2, "We, the people.", "#D9541E"),
    ("Taare Zameen Par", 2007, "Aamir Khan", "Drama,Family", "India", 165, 4.2, "Every child is special.", "#D9541E"),
    ("Lagaan", 2001, "Ashutosh Gowariker", "Adventure,Drama,Sport", "India", 224, 4.1, "Once upon a time in India.", "#D9541E"),
    ("Zindagi Na Milegi Dobara", 2011, "Zoya Akhtar", "Comedy,Drama,Romance", "India", 155, 4.1, "You only live once.", "#D9541E"),
    ("Super Deluxe", 2019, "Thiagarajan Kumararaja", "Comedy,Crime,Drama", "India", 176, 4.2, "Chaos across four intersecting lives.", "#111111"),
    ("Kumbalangi Nights", 2019, "Madhu C. Narayanan", "Comedy,Drama,Romance", "India", 135, 4.3, "Four brothers in a coastal backwater village.", "#D9541E"),
    ("Masaan", 2015, "Neeraj Ghaywan", "Drama,Romance", "India", 109, 4.1, "Two lives intersecting by the Ganges.", "#111111"),
    ("Anora", 2024, "Sean Baker", "Comedy,Drama,Romance", "USA", 139, 4.1, "Love is a hustle.", "#D9541E"),
    ("The Substance", 2024, "Coralie Fargeat", "Drama,Horror,Sci-Fi", "France", 141, 3.9, "If you follow the instructions, what could go wrong?", "#D9541E"),
    ("Conclave", 2024, "Edward Berger", "Drama,Mystery,Thriller", "UK", 120, 4.0, "Behind locked doors, a secret awaits.", "#111111"),
    ("Flow", 2024, "Gints Zilbalodis", "Animation,Adventure", "Latvia", 85, 4.2, "Survive together.", "#D9541E"),
    ("Babylon", 2022, "Damien Chazelle", "Comedy,Drama,History", "USA", 189, 3.7, "A tale of outsized ambition and outrageous excess.", "#D9541E"),
    ("Phantom Thread", 2017, "Paul Thomas Anderson", "Drama,Romance", "USA", 130, 4.0, "A bespoke obsession.", "#111111"),
    ("Boogie Nights", 1997, "Paul Thomas Anderson", "Drama", "USA", 155, 4.0, "The life of a boy, the rise of a star.", "#D9541E"),
    ("A Clockwork Orange", 1971, "Stanley Kubrick", "Crime,Sci-Fi", "UK", 136, 4.1, "Being the adventures of a young man.", "#D9541E"),
    ("Eyes Wide Shut", 1999, "Stanley Kubrick", "Drama,Mystery,Thriller", "USA", 159, 4.0, "Cruise. Kidman. Kubrick.", "#111111"),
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
            "RuntimeMin", "GlobalRating", "LetterboxdRating", "Tagline", "AccentHex",
        ])
        for m in MOVIES:
            title, year, director, genres, country, runtime, imdb_r, tagline, hex_col = m
            # Letterboxd community tends to boost indie/world/auteur picks slightly vs IMDb
            lb_offset = 0.2 if country not in {"USA", "UK"} or "Romance" in genres or "Animation" in genres else (-0.1 if "Action" in genres and year < 2015 else 0.05)
            lb_r = round(min(4.8, max(2.8, imdb_r + lb_offset)), 2)
            writer.writerow([title, year, director, genres, country, runtime, imdb_r, lb_r, tagline, hex_col])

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
