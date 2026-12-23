import "dotenv/config";
import { db, pool } from "./index";
import { categories, events } from "./schema";
import { areas, categoryPhoto, day } from "../features/local";
import { isNull } from "drizzle-orm";
const names = [
  "All Events",
  "Bhandara",
  "Students",
  "Religious",
  "Sports",
  "Music",
  "Welfare",
  "Tech",
  "Fairs",
];
const data: [
  string,
  string,
  string,
  string,
  number,
  number,
  number,
  number,
  string,
][] = [
  [
    "Ganesh Aarti & Mahaprasad",
    "Shree Ganesh Mandal",
    "Ganesh Tekdi Temple",
    "Sitabuldi",
    3,
    0,
    0,
    0,
    "Join the evening aarti and share mahaprasad with the community. Please remove footwear at the entrance.",
  ],
  [
    "Neon Nights • Live Concert",
    "Orange City Live",
    "Kasturchand Park",
    "Civil Lines",
    5,
    1,
    299,
    0,
    "An open-air evening with local bands, indie pop and a closing DJ set. Admission payable at the venue.",
  ],
  [
    "HackNagpur 2026",
    "Campus Code Club",
    "VNIT Auditorium",
    "Ambazari",
    2,
    2,
    0,
    1,
    "Build a solution for a local challenge with fellow students. Bring your laptop and college ID. Teams of up to four can form at the venue.",
  ],
  [
    "Community Bhandara",
    "Seva Mandal",
    "Sai Mandir",
    "Dhantoli",
    1,
    3,
    0,
    1,
    "A free vegetarian lunch of dal, rice, sabzi and puri. Open to everyone while supplies last.",
  ],
  [
    "Nagpur Community Run",
    "Sunday Striders",
    "Japanese Garden",
    "Sadar",
    4,
    4,
    0,
    2,
    "A relaxed 5 km run and a guided cool-down. Bring water and comfortable shoes.",
  ],
  [
    "Free Health Check-up Camp",
    "City Care Volunteers",
    "Community Hall",
    "Mahal",
    6,
    5,
    0,
    2,
    "Volunteer-led basic health screening and awareness session. Walk in during camp hours.",
  ],
  [
    "Acoustic Open Mic",
    "The Jam Room",
    "Coffee House",
    "Dharampeth",
    5,
    6,
    99,
    3,
    "Perform a song or enjoy local acoustic talent in a cosy café. Entry paid at the door.",
  ],
  [
    "Orange City Handicraft Fair",
    "Craft Collective",
    "Exhibition Grounds",
    "Ramdaspeth",
    8,
    7,
    0,
    4,
    "Browse handmade textiles, lamps and pottery from local artisans.",
  ],
  [
    "Web Development Workshop",
    "Builders Club",
    "Innovation Lab",
    "Dharampeth",
    7,
    2,
    0,
    5,
    "Learn TypeScript through hands-on exercises. Bring a laptop.",
  ],
  [
    "Sunday Mahaprasad",
    "Community Kitchen",
    "Temple Ground",
    "Mahal",
    1,
    3,
    0,
    6,
    "Vegetarian lunch and prasad for all ages.",
  ],
  [
    "Intercollege Music Fest",
    "Student Council",
    "College Ground",
    "Sadar",
    2,
    1,
    50,
    7,
    "Cheer on college bands. Bring student ID.",
  ],
  [
    "Lakeside Fun Run",
    "City Runners",
    "Lake Gate",
    "Ambazari",
    4,
    4,
    0,
    8,
    "A beginner-friendly run around the lake.",
  ],
];
async function seed() {
  await db.transaction(async (t) => {
    await t
      .insert(categories)
      .values(
        names.slice(1).map((name, i) => ({
          name,
          icon: i + 1,
          photo: [3, 2, 0, 4, 1, 5, 2, 7][i],
        })),
      )
      .onConflictDoNothing();
    await t
      .insert(categories)
      .values(
        [
          "Volunteering",
          "Workshops",
          "Medical camps",
          "Fitness",
          "Arts & culture",
          "Career fairs",
          "Environment",
          "Markets",
        ].map((name, i) => ({
          name,
          position: i + 1,
          icon: -1,
          photo: 7,
          symbol: ["🤝", "🛠️", "🩺", "🏃", "🎨", "💼", "🌱", "🛍️"][i],
        })),
      )
      .onConflictDoNothing();
    if (process.argv.includes("--categories-only")) return;
    if (
      (await t.select().from(events).where(isNull(events.owner)).limit(1))
        .length
    )
      return;
    await t.insert(events).values(
      data.map(
        ([title, organizer, venue, area, k, p, price, d, description], i) => {
          const start = d
            ? new Date(
                day(Date.now() + d * 86400000) +
                  "T" +
                  (k === 1
                    ? "12"
                    : k === 4
                      ? "07"
                      : p === 1 || k === 5
                        ? "18"
                        : "10") +
                  ":00:00+05:30",
              )
            : new Date(Math.ceil(Date.now() / 1800000 + i * 3 + 1) * 1800000);
          return {
            title,
            organizer,
            venue,
            area,
            price,
            description,
            category: names[k],
            lat: areas[area][0] + ((i % 3) - 1) * 0.005,
            lng: areas[area][1] + 0.004,
            start,
            end: new Date(+start + 10800000),
            image: categoryPhoto(p),
            status: "published",
            capacity: [1, 3, 6, 8].includes(k) ? 0 : 120,
            students: k === 2,
          };
        },
      ),
    );
  });
}
seed().finally(() => pool.end());
