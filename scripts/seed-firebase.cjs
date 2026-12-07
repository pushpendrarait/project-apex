const path = require("path");
const FT_LIB = "C:\\Users\\pushp\\AppData\\Roaming\\npm\\node_modules\\firebase-tools\\lib";
const { getGlobalDefaultAccount } = require(path.join(FT_LIB, "auth"));
const { requireAuth } = require(path.join(FT_LIB, "requireAuth"));
const apiv2 = require(path.join(FT_LIB, "apiv2"));

const PROJECT_ID = "project-apex-pushp";
const API_KEY = "AIzaSyCGdZr3pselCeEL--R58oDCEtcD87bX1Ao";

function toFsVal(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFsVal) } };
  const fields = {};
  for (const [k, v] of Object.entries(val)) fields[k] = toFsVal(v);
  return { mapValue: { fields } };
}

function toFields(obj) {
  const f = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) f[k] = toFsVal(v);
  }
  return f;
}

async function ensureAuthUser({ email, password, displayName }) {
  const signUpRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, displayName, returnSecureToken: true }),
    }
  );
  const signUpJson = await signUpRes.json();
  if (signUpRes.ok && signUpJson.localId) {
    return signUpJson.localId;
  }
  if (signUpJson?.error?.message === "EMAIL_EXISTS") {
    const signInRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
    const signInJson = await signInRes.json();
    if (!signInRes.ok || !signInJson.localId) {
      throw new Error(`Could not sign in existing seeded user ${email}: ${JSON.stringify(signInJson)}`);
    }
    return signInJson.localId;
  }
  throw new Error(`Auth seed failed for ${email}: ${JSON.stringify(signUpJson)}`);
}

async function main() {
  const rohanUid = await ensureAuthUser({
    email: "rohan.player@projectapex.in",
    password: "ApexPlayer#2026",
    displayName: "Rohan Sharma",
  });
  const santoshUid = await ensureAuthUser({
    email: "santosh.owner@apexarena.com",
    password: "ApexOwner#2026",
    displayName: "Santosh Kadam",
  });
  const pushpUid = await ensureAuthUser({
    email: "pushpendra@projectapex.in",
    password: "ApexPlayer#2026",
    displayName: "Pushpendra Rait",
  });

  const acc = getGlobalDefaultAccount();
  await requireAuth({ project: PROJECT_ID, ...acc });
  const baseDoc = `projects/${PROJECT_ID}/databases/(default)/documents`;
  const writes = [];

  const users = [
    {
      uid: rohanUid,
      displayName: "Rohan Sharma",
      fullName: "Rohan Sharma",
      email: "rohan.player@projectapex.in",
      phone: "+91 98201 12345",
      role: "ROLE_PLAYER",
      city: "Thane",
      loyaltyPoints: 250,
      createdAt: Date.now(),
    },
    {
      uid: santoshUid,
      displayName: "Santosh Kadam",
      fullName: "Santosh Kadam",
      email: "santosh.owner@apexarena.com",
      phone: "+91 98190 54321",
      role: "ROLE_OWNER",
      city: "Thane",
      venueId: "ven_thane_apex",
      loyaltyPoints: 420,
      createdAt: Date.now(),
    },
    {
      uid: pushpUid,
      displayName: "Pushpendra Rait",
      fullName: "Pushpendra Rait",
      email: "pushpendra@projectapex.in",
      phone: "+91 98200 88990",
      role: "ROLE_PLAYER",
      city: "Thane",
      loyaltyPoints: 280,
      createdAt: Date.now(),
    },
  ];

  for (const u of users) {
    writes.push({ update: { name: `${baseDoc}/users/${u.uid}`, fields: toFields(u) } });
    const digits = u.phone.replace(/[^0-9]/g, "").slice(-10);
    writes.push({
      update: {
        name: `${baseDoc}/phone_lookup/${digits}`,
        fields: toFields({ uid: u.uid, email: u.email, phone: u.phone, role: u.role }),
      },
    });
  }

  const venues = [
    {
      id: "ven_thane_apex",
      venueId: "ven_thane_apex",
      ownerId: santoshUid,
      name: "Apex Super Arena & Turf",
      area: "Ghodbunder Road",
      locality: "Ghodbunder Road",
      city: "Thane",
      rating: 4.9,
      reviewCount: 384,
      reviewsCount: 384,
      distanceKm: 1.8,
      startingPrice: 799,
      minSlotPricePaise: 79900,
      sports: ["cricket", "football", "badminton", "pickleball"],
      sportTypes: ["CRICKET_TURF", "FOOTBALL_TURF", "BADMINTON", "PICKLEBALL"],
      address: "Near Ovala Ground, Ghodbunder Rd, Thane West 400615",
      addressLine: "Near Ovala Ground, Ghodbunder Rd, Thane West 400615",
      amenities: ["FIFA Grade Turf", "LED Floodlights", "BMS Sound System", "Covered Parking", "Locker & Showers"],
      badge: "FAST-FILLING",
      featured: true,
      hasActiveDiscounts: true,
      status: "ACTIVE",
      imageUrls: ["https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1200&q=80"],
      images: ["https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1200&q=80"],
      createdAt: Date.now(),
    },
    {
      id: "ven_thane_hiranandani",
      venueId: "ven_thane_hiranandani",
      ownerId: santoshUid,
      name: "Hiranandani Sports Hub",
      area: "Hiranandani Estate",
      locality: "Hiranandani Estate",
      city: "Thane",
      rating: 4.8,
      reviewCount: 210,
      reviewsCount: 210,
      distanceKm: 3.2,
      startingPrice: 899,
      minSlotPricePaise: 89900,
      sports: ["badminton", "tennis", "squash", "pool_table"],
      sportTypes: ["BADMINTON", "LAWN_TENNIS", "SQUASH", "POOL_TABLE"],
      address: "The Walk, Hiranandani Estate, Thane West 400607",
      addressLine: "The Walk, Hiranandani Estate, Thane West 400607",
      amenities: ["BWF Approved Wooden Courts", "AC Squash Arenas", "Pro Shop", "Cafe & Smoothies"],
      badge: "TOP RATED",
      featured: true,
      hasActiveDiscounts: false,
      status: "ACTIVE",
      imageUrls: ["https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80"],
      images: ["https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80"],
      createdAt: Date.now(),
    },
    {
      id: "ven_mumbai_bkc",
      venueId: "ven_mumbai_bkc",
      ownerId: santoshUid,
      name: "BKC Pro Sports Complex",
      area: "Bandra Kurla Complex",
      locality: "Bandra Kurla Complex",
      city: "Mumbai",
      rating: 4.9,
      reviewCount: 512,
      reviewsCount: 512,
      distanceKm: 14.5,
      startingPrice: 1499,
      minSlotPricePaise: 149900,
      sports: ["cricket", "football", "pickleball", "multi_sport"],
      sportTypes: ["CRICKET_TURF", "FOOTBALL_TURF", "PICKLEBALL", "MULTI_SPORT"],
      address: "G Block, BKC, Bandra East, Mumbai 400051",
      addressLine: "G Block, BKC, Bandra East, Mumbai 400051",
      amenities: ["7v7 Pro Arena", "Tournament Lighting", "Live Stream Cameras", "Valet Parking"],
      badge: "PREMIER",
      featured: true,
      hasActiveDiscounts: true,
      status: "ACTIVE",
      imageUrls: ["https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80"],
      images: ["https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80"],
      createdAt: Date.now(),
    },
    {
      id: "ven_navi_vashi",
      venueId: "ven_navi_vashi",
      ownerId: santoshUid,
      name: "Vashi Sky Turf & Badminton",
      area: "Sector 17, Vashi",
      locality: "Sector 17, Vashi",
      city: "Navi Mumbai",
      rating: 4.7,
      reviewCount: 175,
      reviewsCount: 175,
      distanceKm: 18.0,
      startingPrice: 699,
      minSlotPricePaise: 69900,
      sports: ["football", "badminton", "pool_table"],
      sportTypes: ["FOOTBALL_TURF", "BADMINTON", "POOL_TABLE"],
      address: "Rooftop, Inorbit Mall Area, Vashi, Navi Mumbai 400703",
      addressLine: "Rooftop, Inorbit Mall Area, Vashi, Navi Mumbai 400703",
      amenities: ["Rooftop Skyline View", "Dual Turf", "Chilled Dugouts", "Steam & Showers"],
      badge: "POPULAR",
      featured: true,
      hasActiveDiscounts: false,
      status: "ACTIVE",
      imageUrls: ["https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=1200&q=80"],
      images: ["https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=1200&q=80"],
      createdAt: Date.now(),
    },
  ];

  for (const v of venues) {
    writes.push({ update: { name: `${baseDoc}/venues/${v.id}`, fields: toFields(v) } });
  }

  const courts = [
    {
      id: "crt_box_cricket_1",
      courtId: "crt_box_cricket_1",
      resourceId: "crt_box_cricket_1",
      venueId: "ven_thane_apex",
      ownerId: santoshUid,
      name: "Pitch 1: Box Cricket Arena",
      sport: "cricket",
      sportTypes: ["CRICKET_TURF"],
      capacity: 14,
      maxPlayers: 14,
      surface: "Monofilament 50mm AstroTurf",
      surfaceType: "Monofilament 50mm AstroTurf",
      indoor: false,
      isIndoor: false,
      dimensions: "110 x 55 ft",
      baseHourlyRate: 800,
      basePricePaise: 80000,
      peakHourlyRate: 1200,
      peakHourPricePaise: 120000,
      oddHourDiscountPct: 35,
    },
    {
      id: "crt_football_1",
      courtId: "crt_football_1",
      resourceId: "crt_football_1",
      venueId: "ven_thane_apex",
      ownerId: santoshUid,
      name: "Turf A: 5-a-Side Football",
      sport: "football",
      sportTypes: ["FOOTBALL_TURF"],
      capacity: 10,
      maxPlayers: 10,
      surface: "FIFA Quality Pro Synthetic Turf",
      surfaceType: "FIFA Quality Pro Synthetic Turf",
      indoor: false,
      isIndoor: false,
      dimensions: "100 x 60 ft",
      baseHourlyRate: 1000,
      basePricePaise: 100000,
      peakHourlyRate: 1500,
      peakHourPricePaise: 150000,
      oddHourDiscountPct: 35,
    },
    {
      id: "crt_badminton_1",
      courtId: "crt_badminton_1",
      resourceId: "crt_badminton_1",
      venueId: "ven_thane_apex",
      ownerId: santoshUid,
      name: "Court 1: BWF Vinyl Badminton",
      sport: "badminton",
      sportTypes: ["BADMINTON"],
      capacity: 4,
      maxPlayers: 4,
      surface: "BWF Approved Shock Absorption Vinyl",
      surfaceType: "BWF Approved Shock Absorption Vinyl",
      indoor: true,
      isIndoor: true,
      dimensions: "44 x 20 ft",
      baseHourlyRate: 450,
      basePricePaise: 45000,
      peakHourlyRate: 700,
      peakHourPricePaise: 70000,
      oddHourDiscountPct: 35,
    },
    {
      id: "crt_pickleball_1",
      courtId: "crt_pickleball_1",
      resourceId: "crt_pickleball_1",
      venueId: "ven_thane_apex",
      ownerId: santoshUid,
      name: "Pickle Court 1: Speed Play",
      sport: "pickleball",
      sportTypes: ["PICKLEBALL"],
      capacity: 4,
      maxPlayers: 4,
      surface: "Textured Acrylic Pro Surface",
      surfaceType: "Textured Acrylic Pro Surface",
      indoor: false,
      isIndoor: false,
      dimensions: "44 x 20 ft",
      baseHourlyRate: 500,
      basePricePaise: 50000,
      peakHourlyRate: 750,
      peakHourPricePaise: 75000,
      oddHourDiscountPct: 35,
    },
    {
      id: "crt_tennis_hiranandani",
      courtId: "crt_tennis_hiranandani",
      resourceId: "crt_tennis_hiranandani",
      venueId: "ven_thane_hiranandani",
      ownerId: santoshUid,
      name: "Centre Court: Lawn Tennis",
      sport: "tennis",
      sportTypes: ["LAWN_TENNIS"],
      capacity: 4,
      maxPlayers: 4,
      surface: "DecoTurf Multi-Layer Hard Court",
      surfaceType: "DecoTurf Multi-Layer Hard Court",
      indoor: false,
      isIndoor: false,
      dimensions: "78 x 36 ft",
      baseHourlyRate: 900,
      basePricePaise: 90000,
      peakHourlyRate: 1300,
      peakHourPricePaise: 130000,
      oddHourDiscountPct: 30,
    },
    {
      id: "crt_squash_hiranandani",
      courtId: "crt_squash_hiranandani",
      resourceId: "crt_squash_hiranandani",
      venueId: "ven_thane_hiranandani",
      ownerId: santoshUid,
      name: "Glass Court: Squash Arena",
      sport: "squash",
      sportTypes: ["SQUASH"],
      capacity: 2,
      maxPlayers: 2,
      surface: "Maple Hardwood Championship Floor",
      surfaceType: "Maple Hardwood Championship Floor",
      indoor: true,
      isIndoor: true,
      dimensions: "32 x 21 ft",
      baseHourlyRate: 700,
      basePricePaise: 70000,
      peakHourlyRate: 950,
      peakHourPricePaise: 95000,
      oddHourDiscountPct: 30,
    },
    {
      id: "crt_bkc_football_1",
      courtId: "crt_bkc_football_1",
      resourceId: "crt_bkc_football_1",
      venueId: "ven_mumbai_bkc",
      ownerId: santoshUid,
      name: "BKC Arena 7v7 Floodlit Turf",
      sport: "football",
      sportTypes: ["FOOTBALL_TURF"],
      capacity: 14,
      maxPlayers: 14,
      surface: "FIFA Quality Pro Synthetic Turf",
      surfaceType: "FIFA Quality Pro Synthetic Turf",
      indoor: false,
      isIndoor: false,
      dimensions: "140 x 85 ft",
      baseHourlyRate: 1500,
      basePricePaise: 150000,
      peakHourlyRate: 2200,
      peakHourPricePaise: 220000,
      oddHourDiscountPct: 25,
    },
    {
      id: "crt_vashi_football_1",
      courtId: "crt_vashi_football_1",
      resourceId: "crt_vashi_football_1",
      venueId: "ven_navi_vashi",
      ownerId: santoshUid,
      name: "Skyline Pitch: 5-a-Side",
      sport: "football",
      sportTypes: ["FOOTBALL_TURF"],
      capacity: 10,
      maxPlayers: 10,
      surface: "Rooftop Cushion Turf",
      surfaceType: "Rooftop Cushion Turf",
      indoor: false,
      isIndoor: false,
      dimensions: "95 x 55 ft",
      baseHourlyRate: 700,
      basePricePaise: 70000,
      peakHourlyRate: 1100,
      peakHourPricePaise: 110000,
      oddHourDiscountPct: 35,
    },
  ];

  for (const c of courts) {
    writes.push({ update: { name: `${baseDoc}/resources/${c.id}`, fields: toFields(c) } });
  }

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const sampleBooking = {
    bookingId: "bk_init_001",
    bookingCode: "ARENA-7391K",
    qrPassToken: "APEX-PASS-ARENA-7391K",
    userId: rohanUid,
    userName: "Rohan Sharma",
    userPhone: "+91 98201 12345",
    ownerId: santoshUid,
    venueId: "ven_thane_apex",
    venueName: "Apex Super Arena & Turf",
    courtId: "crt_box_cricket_1",
    resourceId: "crt_box_cricket_1",
    courtName: "Pitch 1: Box Cricket Arena",
    resourceName: "Pitch 1: Box Cricket Arena",
    sport: "cricket",
    sportType: "CRICKET_TURF",
    date: tomorrow,
    bookingDate: tomorrow,
    slot: "19:00",
    timeSlotRange: "19:00 - 20:00",
    subtotalPaise: 120000,
    finalPayablePaise: 122400,
    pricing: { baseRate: 1200, total: 1224, isOddHour: false },
    status: "CONFIRMED",
    source: "online",
    createdAt: Date.now() - 3600000,
  };
  writes.push({ update: { name: `${baseDoc}/bookings/bk_init_001`, fields: toFields(sampleBooking) } });

  const discounts = [
    { id: "WELCOME50", code: "WELCOME50", flatPaise: 5000, pct: 0, capPaise: 5000, isActive: true, ownerId: santoshUid },
    { id: "THANE50", code: "THANE50", flatPaise: 5000, pct: 0, capPaise: 5000, isActive: true, ownerId: santoshUid },
    { id: "APEX20", code: "APEX20", flatPaise: 0, pct: 20, capPaise: 15000, isActive: true, ownerId: santoshUid },
    { id: "TURF20", code: "TURF20", flatPaise: 0, pct: 20, capPaise: 15000, isActive: true, ownerId: santoshUid },
  ];
  for (const d of discounts) {
    writes.push({ update: { name: `${baseDoc}/discounts/${d.id}`, fields: toFields(d) } });
  }

  writes.push({
    update: {
      name: `${baseDoc}/system/status`,
      fields: toFields({
        status: "UP",
        service: "project-apex-firebase",
        hosting: "Firebase Hosting (Spark)",
        runtime: "Firebase Auth + Cloud Firestore",
        database: "Cloud Firestore (project-apex-pushp)",
        dbConnected: true,
        usersCount: users.length,
        venuesCount: venues.length,
        courtsCount: courts.length,
        bookingsCount: 1,
        updatedAt: Date.now(),
      }),
    },
  });

  const fsCli = new apiv2.Client({ urlPrefix: "https://firestore.googleapis.com", apiVersion: "v1" });
  await fsCli.post(`/${baseDoc}:commit`, { writes });
  console.log(
    `Seeded project-apex-pushp cleanly (${users.length} Auth/Firestore users, ${venues.length} venues, ${courts.length} courts, ${discounts.length} discounts, 1 sample booking, system/status)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
