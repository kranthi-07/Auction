/**
 * Generates realistic initial cricket player lots for the Aurelia Premier League (APL)
 * Mega Auction. All monetary values are stored in INR Lakhs (100 Lakhs = ₹1.00 Cr).
 */
export function createInitialLots(now = Date.now()) {
  const min = 60 * 1000;

  return [
    {
      id: 'player-101',
      lotNumber: '101',
      title: 'Virat "The Chase" Sharma',
      subtitle: 'India • Right-Hand Top-Order Batter • Marquee Set 1',
      category: 'Marquee',
      country: 'India',
      stats: 'Matches: 252 • Runs: 8,004 • Avg: 52.4 • SR: 139.8',
      estimateLow: 1200,
      estimateHigh: 1800,
      startingBid: 200,
      reservePrice: 200,
      currentBid: 1450,
      bidCount: 5,
      highestBidderId: 'seed-bengaluru',
      highestBidderName: 'Bengaluru Royals',
      reserveMet: true,
      endsAt: now + 18 * min,
      extendedCount: 0,
      condition: 'Capped International • Marquee Captaincy Candidate • 100% Fit',
      provenance: 'Retained/Released Marquee Pool • 8x League Century Scorer',
      image: '/assets/player-batter.svg',
      bids: [
        { id: 'b-101-5', amount: 1450, bidderId: 'seed-bengaluru', bidderName: 'Bengaluru Royals', timestamp: now - 2 * min },
        { id: 'b-101-4', amount: 1350, bidderId: 'seed-mumbai', bidderName: 'Mumbai Titans', timestamp: now - 5 * min },
        { id: 'b-101-3', amount: 1250, bidderId: 'seed-bengaluru', bidderName: 'Bengaluru Royals', timestamp: now - 9 * min },
        { id: 'b-101-2', amount: 1150, bidderId: 'seed-delhi', bidderName: 'Delhi Capitals', timestamp: now - 14 * min },
        { id: 'b-101-1', amount: 1050, bidderId: 'seed-mumbai', bidderName: 'Mumbai Titans', timestamp: now - 20 * min }
      ]
    },
    {
      id: 'player-102',
      lotNumber: '102',
      title: 'Jasprit "Yorker" Verma',
      subtitle: 'India • Right-Arm Express Fast Bowler • Death-Overs Specialist',
      category: 'Fast Bowlers',
      country: 'India',
      stats: 'Matches: 133 • Wickets: 184 • Econ: 6.42 • Best: 5/10',
      estimateLow: 1400,
      estimateHigh: 2000,
      startingBid: 200,
      reservePrice: 200,
      currentBid: 1600,
      bidCount: 4,
      highestBidderId: 'seed-mumbai',
      highestBidderName: 'Mumbai Titans',
      reserveMet: true,
      endsAt: now + 4 * min,
      extendedCount: 0,
      condition: 'Capped International • Premier Death-Overs & Powerplay Pacer',
      provenance: 'Marquee Pace Pool • Purple Cap Winner 2024',
      image: '/assets/player-pacer.svg',
      bids: [
        { id: 'b-102-4', amount: 1600, bidderId: 'seed-mumbai', bidderName: 'Mumbai Titans', timestamp: now - 1.2 * min },
        { id: 'b-102-3', amount: 1500, bidderId: 'seed-chennai', bidderName: 'Chennai Kings', timestamp: now - 4 * min },
        { id: 'b-102-2', amount: 1400, bidderId: 'seed-mumbai', bidderName: 'Mumbai Titans', timestamp: now - 8 * min },
        { id: 'b-102-1', amount: 1300, bidderId: 'seed-kolkata', bidderName: 'Kolkata Knights', timestamp: now - 12 * min }
      ]
    },
    {
      id: 'player-103',
      lotNumber: '103',
      title: 'Liam Thorne',
      subtitle: 'Australia • Left-Hand Power Hitter & Seam All-Rounder',
      category: 'All-Rounders',
      country: 'Australia',
      stats: 'Matches: 96 • Runs: 2,410 • SR: 154.2 • Wickets: 78',
      estimateLow: 800,
      estimateHigh: 1200,
      startingBid: 200,
      reservePrice: 200,
      currentBid: 975,
      bidCount: 3,
      highestBidderId: 'seed-kolkata',
      highestBidderName: 'Kolkata Knights',
      reserveMet: true,
      endsAt: now + 25 * min,
      extendedCount: 0,
      condition: 'Overseas Capped • 4-Over Seam Option + Middle-Order Finisher',
      provenance: 'Overseas All-Rounder Set 1 • World Cup Finalist',
      image: '/assets/player-allrounder.svg',
      bids: [
        { id: 'b-103-3', amount: 975, bidderId: 'seed-kolkata', bidderName: 'Kolkata Knights', timestamp: now - 6 * min },
        { id: 'b-103-2', amount: 925, bidderId: 'seed-hyderabad', bidderName: 'Hyderabad Sunrisers', timestamp: now - 15 * min },
        { id: 'b-103-1', amount: 875, bidderId: 'seed-kolkata', bidderName: 'Kolkata Knights', timestamp: now - 24 * min }
      ]
    },
    {
      id: 'player-104',
      lotNumber: '104',
      title: 'Rashid "Mystery" Khan',
      subtitle: 'Afghanistan • Right-Arm Wrist Spinner & Lower-Order Hitter',
      category: 'Spinners',
      country: 'Afghanistan',
      stats: 'Matches: 121 • Wickets: 149 • Econ: 6.68 • SR: 162.1 (Bat)',
      estimateLow: 1000,
      estimateHigh: 1400,
      startingBid: 200,
      reservePrice: 200,
      currentBid: 1125,
      bidCount: 4,
      highestBidderId: 'seed-gujarat',
      highestBidderName: 'Gujarat Giants',
      reserveMet: true,
      endsAt: now + 38 * min,
      extendedCount: 0,
      condition: 'Overseas Capped • Highest T20 Economy Control Among Spinners',
      provenance: 'Overseas Spin Pool • Vice-Captaincy Experience',
      image: '/assets/player-spinner.svg',
      bids: [
        { id: 'b-104-4', amount: 1125, bidderId: 'seed-gujarat', bidderName: 'Gujarat Giants', timestamp: now - 9 * min },
        { id: 'b-104-3', amount: 1025, bidderId: 'seed-chennai', bidderName: 'Chennai Kings', timestamp: now - 18 * min },
        { id: 'b-104-2', amount: 950, bidderId: 'seed-gujarat', bidderName: 'Gujarat Giants', timestamp: now - 28 * min },
        { id: 'b-104-1', amount: 900, bidderId: 'seed-rajasthan', bidderName: 'Rajasthan Royals', timestamp: now - 39 * min }
      ]
    },
    {
      id: 'player-105',
      lotNumber: '105',
      title: 'Rishabh "Flash" Panton',
      subtitle: 'India • Left-Hand Wicketkeeper-Batter • Dynamic Middle Order',
      category: 'Wicketkeepers',
      country: 'India',
      stats: 'Matches: 111 • Runs: 3,284 • Avg: 38.6 • SR: 148.9',
      estimateLow: 1000,
      estimateHigh: 1500,
      startingBid: 200,
      reservePrice: 200,
      currentBid: 1250,
      bidCount: 3,
      highestBidderId: 'seed-delhi',
      highestBidderName: 'Delhi Capitals',
      reserveMet: true,
      endsAt: now + 52 * min,
      extendedCount: 0,
      condition: 'Capped International • Primary Wicketkeeper & Captaincy Option',
      provenance: 'Marquee Wicketkeeper Pool • 95 Dismissals',
      image: '/assets/player-keeper.svg',
      bids: [
        { id: 'b-105-3', amount: 1250, bidderId: 'seed-delhi', bidderName: 'Delhi Capitals', timestamp: now - 11 * min },
        { id: 'b-105-2', amount: 1150, bidderId: 'seed-lucknow', bidderName: 'Lucknow Supergiants', timestamp: now - 22 * min },
        { id: 'b-105-1', amount: 1050, bidderId: 'seed-delhi', bidderName: 'Delhi Capitals', timestamp: now - 35 * min }
      ]
    },
    {
      id: 'player-106',
      lotNumber: '106',
      title: 'Marcus "Blitz" Vance',
      subtitle: 'England • Aggressive Powerplay Opening Batter',
      category: 'Batsmen',
      country: 'England',
      stats: 'Matches: 84 • Runs: 2,690 • Avg: 41.2 • SR: 161.4',
      estimateLow: 500,
      estimateHigh: 850,
      startingBid: 150,
      reservePrice: 150,
      currentBid: 625,
      bidCount: 3,
      highestBidderId: 'seed-punjab',
      highestBidderName: 'Punjab Kings',
      reserveMet: true,
      endsAt: now + 75 * min,
      extendedCount: 0,
      condition: 'Overseas Capped • Highest Powerplay Strike Rate in 2025 Season',
      provenance: 'Overseas Batters Set 1',
      image: '/assets/player-batter.svg',
      bids: [
        { id: 'b-106-3', amount: 625, bidderId: 'seed-punjab', bidderName: 'Punjab Kings', timestamp: now - 13 * min },
        { id: 'b-106-2', amount: 575, bidderId: 'seed-hyderabad', bidderName: 'Hyderabad Sunrisers', timestamp: now - 26 * min },
        { id: 'b-106-1', amount: 525, bidderId: 'seed-punjab', bidderName: 'Punjab Kings', timestamp: now - 40 * min }
      ]
    },
    {
      id: 'player-107',
      lotNumber: '107',
      title: 'Shaheen "Swing" Afridi',
      subtitle: 'Pakistan • Left-Arm New-Ball Fast Bowler',
      category: 'Fast Bowlers',
      country: 'Pakistan',
      stats: 'Matches: 79 • Wickets: 112 • Econ: 7.12 • PP Wkts: 58',
      estimateLow: 650,
      estimateHigh: 1000,
      startingBid: 150,
      reservePrice: 150,
      currentBid: 800,
      bidCount: 2,
      highestBidderId: 'seed-rajasthan',
      highestBidderName: 'Rajasthan Royals',
      reserveMet: true,
      endsAt: now + 100 * min,
      extendedCount: 0,
      condition: 'Overseas Capped • 145+ kmph Left-Arm Swing',
      provenance: 'Overseas Fast Bowlers Set 1',
      image: '/assets/player-pacer.svg',
      bids: [
        { id: 'b-107-2', amount: 800, bidderId: 'seed-rajasthan', bidderName: 'Rajasthan Royals', timestamp: now - 16 * min },
        { id: 'b-107-1', amount: 750, bidderId: 'seed-chennai', bidderName: 'Chennai Kings', timestamp: now - 31 * min }
      ]
    },
    {
      id: 'player-108',
      lotNumber: '108',
      title: 'Devdutt "Anchor" Nair',
      subtitle: 'India • Uncapped All-Rounder (RHB / Off-Spin)',
      category: 'All-Rounders',
      country: 'India',
      stats: 'Matches: 62 • Runs: 1,410 • SR: 136.5 • Wickets: 34',
      estimateLow: 150,
      estimateHigh: 450,
      startingBid: 50,
      reservePrice: 50,
      currentBid: 325,
      bidCount: 3,
      highestBidderId: 'seed-chennai',
      highestBidderName: 'Chennai Kings',
      reserveMet: true,
      endsAt: now + 30 * min,
      extendedCount: 0,
      condition: 'Uncapped Domestic Star • High-Value Utility All-Rounder',
      provenance: 'Domestic All-Rounders Pool • Syed Mushtaq Ali MVP',
      image: '/assets/player-allrounder.svg',
      bids: [
        { id: 'b-108-3', amount: 325, bidderId: 'seed-chennai', bidderName: 'Chennai Kings', timestamp: now - 7 * min },
        { id: 'b-108-2', amount: 300, bidderId: 'seed-lucknow', bidderName: 'Lucknow Supergiants', timestamp: now - 17 * min },
        { id: 'b-108-1', amount: 275, bidderId: 'seed-chennai', bidderName: 'Chennai Kings', timestamp: now - 27 * min }
      ]
    }
  ];
}

/**
 * Cricket auction bid increment schedule (amounts in INR Lakhs).
 * - Under ₹2.00 Cr (200L): +₹10 Lakhs
 * - ₹2.00 Cr – ₹5.00 Cr: +₹25 Lakhs
 * - ₹5.00 Cr – ₹10.00 Cr: +₹50 Lakhs
 * - ₹10.00 Cr+: +₹1.00 Cr (100 Lakhs)
 */
export function getMinIncrement(currentBidLakhs) {
  if (currentBidLakhs < 200) return 10;
  if (currentBidLakhs < 500) return 25;
  if (currentBidLakhs < 1000) return 50;
  return 100;
}
