/* ==========================================================================
   Aada Va — Domain Metadata, Venues & Relative-Date Seed Data
   ========================================================================== */

(function () {
  "use strict";

  const CURRENT_USER_ID = "user-karthik";

  const SPORTS = {
    football: {
      id: "football",
      label: "Football",
      autoTitle: "5v5 Night Football",
      image: "assets/football.svg",
      defaultCapacity: 10,
      defaultCost: 1800,
    },
    badminton: {
      id: "badminton",
      label: "Badminton",
      autoTitle: "Doubles Badminton Session",
      image: "assets/badminton.svg",
      defaultCapacity: 8,
      defaultCost: 1200,
    },
    pickleball: {
      id: "pickleball",
      label: "Pickleball",
      autoTitle: "Open Pickleball Play",
      image: "assets/pickleball.svg",
      defaultCapacity: 8,
      defaultCost: 1400,
    },
    cricket: {
      id: "cricket",
      label: "Cricket",
      autoTitle: "Night Box Cricket Match",
      image: "assets/cricket.svg",
      defaultCapacity: 14,
      defaultCost: 2100,
    },
  };

  const SPORT_ORDER = ["football", "badminton", "pickleball", "cricket"];

  /**
   * Triplicane, Chennai venues with street addresses, Google Maps links,
   * and coordinates aligned to our inline SVG map (viewBox 0 0 420 220).
   */
  const TRIPLICANE_VENUES = [
    {
      id: "marina-turf",
      name: "Marina Turf Arena",
      area: "Wallajah Rd",
      address: "18 Wallajah Rd, Near Chepauk Stadium, Triplicane, Chennai 600005",
      mapsQuery: "Marina Turf Arena Wallajah Road Triplicane Chennai",
      mapX: 256,
      mapY: 54,
    },
    {
      id: "chepauk-smash",
      name: "Chepauk Smash Club",
      area: "Bells Rd",
      address: "42 Bells Rd, Chepauk, Triplicane, Chennai 600005",
      mapsQuery: "Chepauk Smash Club Bells Road Triplicane Chennai",
      mapX: 216,
      mapY: 88,
    },
    {
      id: "ice-house-pb",
      name: "Ice House Pickleball Deck",
      area: "Bharathi Salai",
      address: "105 Bharathi Salai, Near Vivekananda House, Triplicane, Chennai 600005",
      mapsQuery: "Bharathi Salai Vivekananda House Triplicane Chennai",
      mapX: 274,
      mapY: 162,
    },
    {
      id: "chepauk-box-cricket",
      name: "Chepauk Box Cricket Turf",
      area: "Bells Rd",
      address: "64 Bells Rd, Opposite University Grounds, Triplicane, Chennai 600005",
      mapsQuery: "Bells Road Chepauk Cricket Turf Triplicane Chennai",
      mapX: 196,
      mapY: 108,
    },
    {
      id: "parthasarathy-turf",
      name: "Parthasarathy Arena Turf",
      area: "Big St",
      address: "27 Big St, Near Parthasarathy Temple Tank, Triplicane, Chennai 600005",
      mapsQuery: "Parthasarathy Temple Tank Big Street Triplicane Chennai",
      mapX: 124,
      mapY: 138,
    },
    {
      id: "triplicane-shuttle",
      name: "Triplicane Shuttle Hub",
      area: "Pycrofts Rd",
      address: "89 Pycrofts Rd (Bharathi Salai East), Triplicane, Chennai 600005",
      mapsQuery: "Pycrofts Road Triplicane Chennai",
      mapX: 158,
      mapY: 168,
    },
  ];

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function addDays(base, days) {
    const next = new Date(base.getTime());
    next.setDate(next.getDate() + days);
    return toIsoDate(next);
  }

  function getDefaultProfile() {
    return {
      id: CURRENT_USER_ID,
      name: "Karthik Rajan",
      mobile: "98401 44512",
      neighborhood: "Triplicane, Chennai",
      memberSince: "Member since Jan 2025",
      upiId: "karthik.triplicane@okaxis",
      upiMobile: "98401 44512",
      reminders: true,
      defaultCashAllowed: true,
      rememberMe: true,
      signedOut: false,
    };
  }

  function buildSeedSessions() {
    const now = new Date();
    const d0 = addDays(now, 0);
    const d1 = addDays(now, 1);
    const d2 = addDays(now, 2);
    const d3 = addDays(now, 3);
    const d4 = addDays(now, 4);
    const d5 = addDays(now, 5);
    const dPast1 = addDays(now, -2);
    const dPast2 = addDays(now, -7);

    // Ensure today's evening session is in the future regardless of time of day
    const todayEveningStart = now.getHours() >= 21 ? "23:00" : "20:00";
    const todayEveningEnd = now.getHours() >= 21 ? "23:55" : "21:30";
    const todayDate = now.getHours() >= 22 ? d1 : d0;

    return [
      {
        id: "sess-marina-5v5",
        sport: "football",
        title: "5v5 Night Football",
        venueName: "Marina Turf Arena",
        venueLocation: "18 Wallajah Rd, Near Chepauk Stadium, Triplicane, Chennai 600005",
        mapX: 256,
        mapY: 54,
        date: todayDate,
        startTime: todayEveningStart,
        endTime: todayEveningEnd,
        totalCost: 1800,
        capacity: 10,
        allowCash: true,
        upiId: "karthik.triplicane@okaxis",
        upiMobile: "98401 44512",
        qrDataUrl: "",
        hostId: CURRENT_USER_ID,
        hostName: "Karthik Rajan",
        status: "active", // active | archived | cancelled
        participants: [
          { id: "p-101", name: "Karthik Rajan", mobile: "98401 44512", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-102", name: "Aravind Kumar", mobile: "98402 11840", paymentStatus: "paid", method: "upi" },
          { id: "p-103", name: "Surya Prakash", mobile: "97901 66213", paymentStatus: "paid", method: "upi" },
          { id: "p-104", name: "Vignesh Balaji", mobile: "98842 54910", paymentStatus: "cash", method: "cash" },
          { id: "p-105", name: "Naveen S.", mobile: "94443 20194", paymentStatus: "pending", method: "upi" },
          { id: "p-106", name: "Dinesh Babu", mobile: "90031 77428", paymentStatus: "paid", method: "upi" },
          { id: "p-107", name: "Praveen Raj", mobile: "98409 88211", paymentStatus: "cash", method: "cash" },
        ],
      },
      {
        id: "sess-chepauk-smash",
        sport: "badminton",
        title: "Doubles Badminton Session",
        venueName: "Chepauk Smash Club",
        venueLocation: "42 Bells Rd, Chepauk, Triplicane, Chennai 600005",
        mapX: 216,
        mapY: 88,
        date: d1,
        startTime: "06:30",
        endTime: "08:00",
        totalCost: 1200,
        capacity: 8,
        allowCash: true,
        upiId: "harish.smash@okicici",
        upiMobile: "97908 22310",
        qrDataUrl: "",
        hostId: "host-harish",
        hostName: "Harish Shankar",
        status: "active",
        participants: [
          { id: "p-201", name: "Harish Shankar", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-202", name: "Karthik Rajan", userId: CURRENT_USER_ID, paymentStatus: "paid", method: "upi" },
          { id: "p-203", name: "Divya Menon", paymentStatus: "paid", method: "upi" },
          { id: "p-204", name: "Rohan Iyer", paymentStatus: "cash", method: "cash" },
          { id: "p-205", name: "Meera Nair", paymentStatus: "pending", method: "upi" },
          { id: "p-206", name: "Santhosh K.", paymentStatus: "paid", method: "upi" },
        ],
      },
      {
        id: "sess-icehouse-pb",
        sport: "pickleball",
        title: "Dusk Pickleball Open Play",
        venueName: "Ice House Pickleball Deck",
        venueLocation: "105 Bharathi Salai, Near Vivekananda House, Triplicane, Chennai 600005",
        mapX: 274,
        mapY: 162,
        date: d2,
        startTime: "18:00",
        endTime: "19:30",
        totalCost: 1600,
        capacity: 8,
        allowCash: false, // UPI Only
        upiId: "ananya.pb@okhdfcbank",
        upiMobile: "98840 61204",
        qrDataUrl: "",
        hostId: "host-ananya",
        hostName: "Ananya Venkat",
        status: "active",
        participants: [
          { id: "p-301", name: "Ananya Venkat", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-302", name: "Vikram Subramanian", paymentStatus: "paid", method: "upi" },
          { id: "p-303", name: "Priya Krishnan", paymentStatus: "paid", method: "upi" },
          { id: "p-304", name: "Siddharth R.", paymentStatus: "pending", method: "upi" },
          { id: "p-305", name: "Shruti Ramesh", paymentStatus: "paid", method: "upi" },
        ],
      },
      {
        id: "sess-chepauk-cricket",
        sport: "cricket",
        title: "Night Box Cricket Match",
        venueName: "Chepauk Box Cricket Turf",
        venueLocation: "64 Bells Rd, Opposite University Grounds, Triplicane, Chennai 600005",
        mapX: 196,
        mapY: 108,
        date: d3,
        startTime: "19:30",
        endTime: "21:30",
        totalCost: 2100,
        capacity: 14,
        allowCash: true,
        upiId: "ashwin.chepauk@ybl",
        upiMobile: "94441 78022",
        qrDataUrl: "",
        hostId: "host-ashwin",
        hostName: "Ashwin Murali",
        status: "active",
        participants: [
          { id: "p-401", name: "Ashwin Murali", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-402", name: "Kiran Joseph", paymentStatus: "cash", method: "cash" },
          { id: "p-403", name: "Balaji S.", paymentStatus: "paid", method: "upi" },
          { id: "p-404", name: "Sathish Kumar", paymentStatus: "paid", method: "upi" },
          { id: "p-405", name: "Manoj V.", paymentStatus: "pending", method: "upi" },
          { id: "p-406", name: "Deepak Natarajan", paymentStatus: "paid", method: "upi" },
          { id: "p-407", name: "Saravanan M.", paymentStatus: "cash", method: "cash" },
          { id: "p-408", name: "Gokul R.", paymentStatus: "paid", method: "upi" },
          { id: "p-409", name: "Raghav P.", paymentStatus: "pending", method: "upi" },
          { id: "p-410", name: "Bharath T.", paymentStatus: "paid", method: "upi" },
        ],
      },
      {
        id: "sess-parthasarathy-7v7",
        sport: "football",
        title: "7v7 Turf Football",
        venueName: "Parthasarathy Arena Turf",
        venueLocation: "27 Big St, Near Parthasarathy Temple Tank, Triplicane, Chennai 600005",
        mapX: 124,
        mapY: 138,
        date: d4,
        startTime: "18:30",
        endTime: "20:00",
        totalCost: 2800,
        capacity: 14,
        allowCash: true,
        upiId: "farhan.aadava@okaxis",
        upiMobile: "90030 55419",
        qrDataUrl: "",
        hostId: "host-farhan",
        hostName: "Farhan Ahmed",
        status: "active",
        participants: [
          { id: "p-501", name: "Farhan Ahmed", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-502", name: "Imran Khan", paymentStatus: "paid", method: "upi" },
          { id: "p-503", name: "Ajay Dev", paymentStatus: "paid", method: "upi" },
          { id: "p-504", name: "Vishal R.", paymentStatus: "cash", method: "cash" },
          { id: "p-505", name: "Nikhil Thomas", paymentStatus: "pending", method: "upi" },
          { id: "p-506", name: "Yogesh K.", paymentStatus: "paid", method: "upi" },
          { id: "p-507", name: "Sriram B.", paymentStatus: "paid", method: "upi" },
          { id: "p-508", name: "Arjun Menon", paymentStatus: "cash", method: "cash" },
        ],
      },
      {
        id: "sess-shuttle-hub",
        sport: "badminton",
        title: "Doubles Badminton Session",
        venueName: "Triplicane Shuttle Hub",
        venueLocation: "89 Pycrofts Rd (Bharathi Salai East), Triplicane, Chennai 600005",
        mapX: 158,
        mapY: 168,
        date: d5,
        startTime: "07:00",
        endTime: "08:30",
        totalCost: 1000,
        capacity: 8,
        allowCash: false,
        upiId: "keerthi.shuttle@okicici",
        upiMobile: "98409 33180",
        qrDataUrl: "",
        hostId: "host-keerthi",
        hostName: "Keerthi Rajendran",
        status: "active",
        participants: [
          { id: "p-601", name: "Keerthi Rajendran", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-602", name: "Swathi K.", paymentStatus: "paid", method: "upi" },
          { id: "p-603", name: "Lakshmi N.", paymentStatus: "paid", method: "upi" },
          { id: "p-604", name: "Varun M.", paymentStatus: "pending", method: "upi" },
        ],
      },
      // Past Session 1: Completed (past end time, still active status -> shows Edit | Close)
      {
        id: "sess-past-hosted-completed",
        sport: "football",
        title: "5v5 Night Football",
        venueName: "Marina Turf Arena",
        venueLocation: "18 Wallajah Rd, Near Chepauk Stadium, Triplicane, Chennai 600005",
        mapX: 256,
        mapY: 54,
        date: dPast1,
        startTime: "19:00",
        endTime: "20:30",
        totalCost: 1800,
        capacity: 10,
        allowCash: true,
        upiId: "karthik.triplicane@okaxis",
        upiMobile: "98401 44512",
        qrDataUrl: "",
        hostId: CURRENT_USER_ID,
        hostName: "Karthik Rajan",
        status: "active",
        participants: [
          { id: "p-701", name: "Karthik Rajan", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-702", name: "Aravind Kumar", paymentStatus: "paid", method: "upi" },
          { id: "p-703", name: "Dinesh Babu", paymentStatus: "paid", method: "upi" },
          { id: "p-704", name: "Surya Prakash", paymentStatus: "paid", method: "upi" },
          { id: "p-705", name: "Vignesh Balaji", paymentStatus: "cash", method: "cash" },
          { id: "p-706", name: "Naveen S.", paymentStatus: "pending", method: "upi" },
          { id: "p-707", name: "Praveen Raj", paymentStatus: "paid", method: "upi" },
          { id: "p-708", name: "Gokul R.", paymentStatus: "cash", method: "cash" },
        ],
      },
      // Past Session 2: Already Archived (shows Review Payments | Details)
      {
        id: "sess-past-archived",
        sport: "cricket",
        title: "Night Box Cricket Match",
        venueName: "Chepauk Box Cricket Turf",
        venueLocation: "64 Bells Rd, Opposite University Grounds, Triplicane, Chennai 600005",
        mapX: 196,
        mapY: 108,
        date: dPast2,
        startTime: "20:00",
        endTime: "22:00",
        totalCost: 2400,
        capacity: 12,
        allowCash: true,
        upiId: "karthik.triplicane@okaxis",
        upiMobile: "98401 44512",
        qrDataUrl: "",
        hostId: CURRENT_USER_ID,
        hostName: "Karthik Rajan",
        status: "archived",
        participants: [
          { id: "p-801", name: "Karthik Rajan", paymentStatus: "paid", method: "upi", isHost: true },
          { id: "p-802", name: "Ashwin Murali", paymentStatus: "paid", method: "upi" },
          { id: "p-803", name: "Balaji S.", paymentStatus: "paid", method: "upi" },
          { id: "p-804", name: "Deepak Natarajan", paymentStatus: "paid", method: "upi" },
          { id: "p-805", name: "Manoj V.", paymentStatus: "pending", method: "upi" },
          { id: "p-806", name: "Kiran Joseph", paymentStatus: "cash", method: "cash" },
          { id: "p-807", name: "Raghav P.", paymentStatus: "paid", method: "upi" },
          { id: "p-808", name: "Saravanan M.", paymentStatus: "paid", method: "upi" },
          { id: "p-809", name: "Sathish Kumar", paymentStatus: "paid", method: "upi" },
          { id: "p-810", name: "Bharath T.", paymentStatus: "paid", method: "upi" },
        ],
      },
    ];
  }

  window.TFC_DATA = {
    CURRENT_USER_ID,
    SPORTS,
    SPORT_ORDER,
    TRIPLICANE_VENUES,
    toIsoDate,
    addDays,
    getDefaultProfile,
    buildSeedSessions,
  };
})();
