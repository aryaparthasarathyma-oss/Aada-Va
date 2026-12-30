/* ==========================================================================
   Aada Va — Domain Metadata & Triplicane Venues (ZERO fake sample data)
   All sessions, participants, and profiles come live from WoWSQL.
   ========================================================================== */

(function () {
  "use strict";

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
   * Triplicane, Chennai venue directory (locations & map pin coordinates)
   * used for Google Maps dropdown suggestions and the Triplicane SVG map.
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

  function getEmptyProfile() {
    return {
      id: "",
      name: "",
      mobile: "",
      neighborhood: "Triplicane, Chennai",
      memberSince: "Member",
      upiId: "",
      upiMobile: "",
      qrDataUrl: "",
      reminders: true,
      defaultCashAllowed: true,
      rememberMe: true,
      signedOut: true,
    };
  }

  window.TFC_DATA = {
    SPORTS,
    SPORT_ORDER,
    TRIPLICANE_VENUES,
    toIsoDate,
    addDays,
    getEmptyProfile,
  };
})();
