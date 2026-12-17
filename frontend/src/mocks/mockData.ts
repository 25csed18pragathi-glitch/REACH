import type {
  AuthResponse,
  CreateDonationPayload,
  CreateRequestPayload,
  Donation,
  DonationRequest,
  DonationStatus,
  GeoCoordinates,
  ReceiverProfile,
  RegisterPayload,
  RequestStatus,
  User,
} from "../types";

/**
 * TEMPORARY MOCK DATA LAYER
 * -------------------------
 * Used automatically ONLY when a backend endpoint returns 404/405/501 (not yet implemented)
 * or when the backend server is unreachable. Once the FastAPI endpoints are deployed,
 * the Axios API modules will use live backend responses directly.
 */

const STORAGE_KEYS = {
  DONATIONS: "reach_mock_donations_v1",
  REQUESTS: "reach_mock_requests_v1",
  RECEIVER_PROFILE: "reach_mock_receiver_profile_v1",
  USERS: "reach_mock_users_v1",
};

const DEFAULT_COORDS: GeoCoordinates = { lat: 12.9716, lng: 77.5946 };

const INITIAL_USERS: Array<User & { password: string }> = [
  {
    id: "donor-1",
    name: "Aarav Mehta",
    email: "donor@reach.org",
    password: "password123",
    role: "donor",
    organization: "GreenPlate Kitchen",
    phone: "+91 98765 43210",
    address: "Indiranagar, Bengaluru",
    coordinates: { lat: 12.9784, lng: 77.6408 },
  },
  {
    id: "receiver-1",
    name: "Priya Nair",
    email: "receiver@reach.org",
    password: "password123",
    role: "receiver",
    organization: "Hope Shelter Foundation",
    phone: "+91 98111 22334",
    address: "Koramangala, Bengaluru",
    coordinates: { lat: 12.9352, lng: 77.6245 },
  },
  {
    id: "volunteer-1",
    name: "Karthik Rao",
    email: "volunteer@reach.org",
    password: "password123",
    role: "volunteer",
    organization: "REACH Community Fleet",
    phone: "+91 99000 11223",
    address: "MG Road, Bengaluru",
    coordinates: DEFAULT_COORDS,
  },
];

const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 3600 * 1000).toISOString();

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86400 * 1000).toISOString();

const INITIAL_DONATIONS: Donation[] = [
  {
    id: "don-101",
    donorId: "donor-1",
    donorName: "GreenPlate Kitchen",
    title: "Fresh Cooked Vegetable Pulao & Dal",
    category: "Food",
    quantity: 60,
    remainingQuantity: 40,
    unit: "meals",
    description:
      "Surplus lunch prepared for a corporate event. Packed in food-grade stainless steel containers and ready for immediate pickup.",
    imageUrl:
      "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
    condition: "Freshly Prepared",
    location: "100 Feet Road, Indiranagar, Bengaluru",
    coordinates: { lat: 12.9784, lng: 77.6408 },
    pickupDeadline: hoursFromNow(4),
    status: "Available",
    foodSafety: {
      storageType: "Refrigerated",
      preparedAt: hoursFromNow(-2),
      expiresAt: hoursFromNow(6),
      allergens: "Contains dairy (ghee); nut-free",
      hygieneConfirmed: true,
    },
    createdAt: daysAgo(0),
  },
  {
    id: "don-102",
    donorId: "donor-1",
    donorName: "GreenPlate Kitchen",
    title: "Winter Blankets & Warm Jackets",
    category: "Clothes",
    quantity: 35,
    remainingQuantity: 35,
    unit: "pieces",
    description:
      "Clean, freshly laundered fleece blankets and assorted adult jackets packed in sealed cartons.",
    imageUrl:
      "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=800&q=80",
    condition: "Gently Used & Sanitized",
    location: "Ulsoor Lake Road, Bengaluru",
    coordinates: { lat: 12.9817, lng: 77.6285 },
    pickupDeadline: hoursFromNow(48),
    status: "Available",
    createdAt: daysAgo(1),
  },
  {
    id: "don-103",
    donorId: "donor-2",
    donorName: "Sunrise Bakery & Cafe",
    title: "Whole Wheat Bread Loaves & Croissants",
    category: "Food",
    quantity: 45,
    remainingQuantity: 45,
    unit: "packs",
    description:
      "End-of-day baked goods wrapped individually. Ideal for breakfast distribution.",
    condition: "Freshly Baked",
    location: "Church Street, MG Road, Bengaluru",
    coordinates: { lat: 12.975, lng: 77.6042 },
    pickupDeadline: hoursFromNow(12),
    status: "Available",
    foodSafety: {
      storageType: "Ambient",
      preparedAt: hoursFromNow(-5),
      expiresAt: hoursFromNow(24),
      allergens: "Wheat, gluten, trace dairy",
      hygieneConfirmed: true,
    },
    createdAt: daysAgo(0),
  },
  {
    id: "don-104",
    donorId: "donor-1",
    donorName: "GreenPlate Kitchen",
    title: "Family Hygiene & First-Aid Kits",
    category: "Essentials",
    quantity: 25,
    remainingQuantity: 0,
    unit: "kits",
    description:
      "Sealed kits containing soap, toothpaste, sanitary pads, bandages, and antiseptic wipes.",
    condition: "Brand New / Sealed",
    location: "Domlur Flyover, Bengaluru",
    coordinates: { lat: 12.9609, lng: 77.6387 },
    pickupDeadline: hoursFromNow(24),
    status: "Picked Up",
    createdAt: daysAgo(3),
  },
  {
    id: "don-105",
    donorId: "donor-3",
    donorName: "Metro Care Pharmacy",
    title: "ORS Packets & Bottled Drinking Water",
    category: "Essentials",
    quantity: 120,
    remainingQuantity: 120,
    unit: "bottles",
    description:
      "Unopened 1L drinking water cases with electrolyte packets for community relief camps.",
    condition: "Brand New / Sealed",
    location: "Jayanagar 4th Block, Bengaluru",
    coordinates: { lat: 12.9299, lng: 77.5824 },
    pickupDeadline: hoursFromNow(36),
    status: "Available",
    createdAt: daysAgo(1),
  },
];

const INITIAL_REQUESTS: DonationRequest[] = [
  {
    id: "req-201",
    donationId: "don-101",
    donationTitle: "Fresh Cooked Vegetable Pulao & Dal",
    donationCategory: "Food",
    donorName: "GreenPlate Kitchen",
    receiverId: "receiver-1",
    receiverName: "Hope Shelter Foundation",
    requestedQuantity: 20,
    allocatedQuantity: 20,
    unit: "meals",
    pickupLocation: "100 Feet Road, Indiranagar, Bengaluru",
    notes: "Pickup van arriving at 6:30 PM",
    status: "Approved",
    createdAt: daysAgo(0),
    updatedAt: daysAgo(0),
  },
  {
    id: "req-202",
    donationId: "don-104",
    donationTitle: "Family Hygiene & First-Aid Kits",
    donationCategory: "Essentials",
    donorName: "GreenPlate Kitchen",
    receiverId: "receiver-1",
    receiverName: "Hope Shelter Foundation",
    requestedQuantity: 25,
    allocatedQuantity: 25,
    unit: "kits",
    pickupLocation: "Domlur Flyover, Bengaluru",
    notes: "Distributed to 25 families in South Ward",
    status: "Fulfilled",
    createdAt: daysAgo(3),
    updatedAt: daysAgo(2),
  },
  {
    id: "req-203",
    donationId: "don-102",
    donationTitle: "Winter Blankets & Warm Jackets",
    donationCategory: "Clothes",
    donorName: "GreenPlate Kitchen",
    receiverId: "receiver-2",
    receiverName: "Night Care Outreach",
    requestedQuantity: 15,
    unit: "pieces",
    pickupLocation: "Ulsoor Lake Road, Bengaluru",
    notes: "Needed for night shelter residents",
    status: "Pending",
    createdAt: daysAgo(0),
    updatedAt: daysAgo(0),
  },
];

const INITIAL_RECEIVER_PROFILE: ReceiverProfile = {
  userId: "receiver-1",
  name: "Priya Nair",
  organization: "Hope Shelter Foundation",
  phone: "+91 98111 22334",
  address: "Koramangala 4th Block, Bengaluru",
  coordinates: { lat: 12.9352, lng: 77.6245 },
  requiredCategories: ["Food", "Clothes", "Essentials"],
  preferredRadiusKm: 12,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in mock mode
  }
}

export function calculateDistanceKm(
  a: GeoCoordinates,
  b: GeoCoordinates
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return Number((2 * earthRadiusKm * Math.asin(Math.sqrt(h))).toFixed(1));
}

export const mockStore = {
  login(email: string, password: string): AuthResponse {
    const users = readStorage(STORAGE_KEYS.USERS, INITIAL_USERS);
    const match = users.find(
      (u) => u.email.toLowerCase() === email.toLowerCase()
    );
    if (!match || (password && match.password !== password)) {
      throw new Error(
        "Invalid credentials. Try demo accounts: donor@reach.org / receiver@reach.org (password: password123)"
      );
    }
    const { password: _pwd, ...safeUser } = match;
    return {
      access_token: `mock-jwt-${safeUser.id}`,
      token_type: "bearer",
      user: safeUser,
      isMock: true,
    };
  },

  register(payload: RegisterPayload): AuthResponse {
    const users = readStorage(STORAGE_KEYS.USERS, INITIAL_USERS);
    const exists = users.some(
      (u) => u.email.toLowerCase() === payload.email.toLowerCase()
    );
    if (exists) {
      throw new Error("An account with this email already exists.");
    }
    const newUser: User & { password: string } = {
      id: `${payload.role}-${Date.now()}`,
      name: payload.name,
      email: payload.email,
      password: payload.password,
      role: payload.role,
      organization: payload.organization || payload.name,
      phone: payload.phone,
      address: payload.address || "Bengaluru",
      coordinates: DEFAULT_COORDS,
    };
    writeStorage(STORAGE_KEYS.USERS, [...users, newUser]);
    const { password: _pwd, ...safeUser } = newUser;
    return {
      access_token: `mock-jwt-${safeUser.id}`,
      token_type: "bearer",
      user: safeUser,
      isMock: true,
    };
  },

  getDonations(): Donation[] {
    return readStorage(STORAGE_KEYS.DONATIONS, INITIAL_DONATIONS);
  },

  createDonation(payload: CreateDonationPayload, user: User | null): Donation {
    const donations = this.getDonations();
    const created: Donation = {
      id: `don-${Date.now()}`,
      donorId: user?.id || "donor-1",
      donorName: user?.organization || user?.name || "Community Donor",
      title: payload.title,
      category: payload.category,
      quantity: payload.quantity,
      remainingQuantity: payload.quantity,
      unit: payload.unit,
      description: payload.description,
      imageUrl: payload.imageUrl,
      condition: payload.condition,
      location: payload.location,
      coordinates: payload.coordinates,
      pickupDeadline: payload.pickupDeadline,
      status: "Available",
      foodSafety: payload.foodSafety,
      createdAt: new Date().toISOString(),
    };
    writeStorage(STORAGE_KEYS.DONATIONS, [created, ...donations]);
    return created;
  },

  updateDonation(id: string, patch: Partial<CreateDonationPayload>): Donation {
    const donations = this.getDonations();
    let updatedItem: Donation | null = null;
    const next = donations.map((item) => {
      if (item.id !== id) return item;
      const quantityDelta =
        patch.quantity !== undefined ? patch.quantity - item.quantity : 0;
      updatedItem = {
        ...item,
        ...patch,
        remainingQuantity: Math.max(0, item.remainingQuantity + quantityDelta),
      };
      return updatedItem;
    });
    if (!updatedItem) {
      throw new Error("Donation not found.");
    }
    writeStorage(STORAGE_KEYS.DONATIONS, next);
    return updatedItem;
  },

  updateDonationStatus(id: string, status: DonationStatus): Donation {
    const donations = this.getDonations();
    let updatedItem: Donation | null = null;
    const next = donations.map((item) => {
      if (item.id !== id) return item;
      updatedItem = {
        ...item,
        status,
        remainingQuantity: status === "Picked Up" ? 0 : item.remainingQuantity,
      };
      return updatedItem;
    });
    if (!updatedItem) {
      throw new Error("Donation not found.");
    }
    writeStorage(STORAGE_KEYS.DONATIONS, next);
    return updatedItem;
  },

  deleteDonation(id: string): void {
    const donations = this.getDonations();
    writeStorage(
      STORAGE_KEYS.DONATIONS,
      donations.filter((d) => d.id !== id)
    );
  },

  getRequests(): DonationRequest[] {
    return readStorage(STORAGE_KEYS.REQUESTS, INITIAL_REQUESTS);
  },

  createRequest(
    payload: CreateRequestPayload,
    user: User | null
  ): DonationRequest {
    const donations = this.getDonations();
    const donation = donations.find((d) => d.id === payload.donationId);
    if (!donation) {
      throw new Error("Selected donation no longer exists.");
    }
    if (payload.requestedQuantity > donation.remainingQuantity) {
      throw new Error(
        `Only ${donation.remainingQuantity} ${donation.unit} available.`
      );
    }

    const now = new Date().toISOString();
    const newReq: DonationRequest = {
      id: `req-${Date.now()}`,
      donationId: donation.id,
      donationTitle: donation.title,
      donationCategory: donation.category,
      donorName: donation.donorName,
      receiverId: user?.id || "receiver-1",
      receiverName: user?.organization || user?.name || "Community Receiver",
      requestedQuantity: payload.requestedQuantity,
      unit: donation.unit,
      pickupLocation: donation.location,
      notes: payload.notes,
      status: "Pending",
      createdAt: now,
      updatedAt: now,
    };

    const requests = this.getRequests();
    writeStorage(STORAGE_KEYS.REQUESTS, [newReq, ...requests]);
    return newReq;
  },

  updateRequestStatus(id: string, status: RequestStatus): DonationRequest {
    const requests = this.getRequests();
    let updatedReq: DonationRequest | null = null;
    const nextRequests = requests.map((req) => {
      if (req.id !== id) return req;
      updatedReq = {
        ...req,
        status,
        allocatedQuantity:
          status === "Approved" || status === "Fulfilled"
            ? req.allocatedQuantity ?? req.requestedQuantity
            : req.allocatedQuantity,
        updatedAt: new Date().toISOString(),
      };
      return updatedReq;
    });

    if (!updatedReq) {
      throw new Error("Request not found.");
    }

    const resolvedReq: DonationRequest = updatedReq;
    if (status === "Approved") {
      const donations = this.getDonations().map((don) => {
        if (don.id !== resolvedReq.donationId) return don;
        const nextRemaining = Math.max(
          0,
          don.remainingQuantity - resolvedReq.requestedQuantity
        );
        return {
          ...don,
          remainingQuantity: nextRemaining,
          status: nextRemaining === 0 ? ("Reserved" as DonationStatus) : don.status,
        };
      });
      writeStorage(STORAGE_KEYS.DONATIONS, donations);
    }

    if (status === "Fulfilled") {
      const donations = this.getDonations().map((don) => {
        if (don.id !== resolvedReq.donationId) return don;
        return {
          ...don,
          status: don.remainingQuantity === 0 ? ("Picked Up" as DonationStatus) : don.status,
        };
      });
      writeStorage(STORAGE_KEYS.DONATIONS, donations);
    }

    writeStorage(STORAGE_KEYS.REQUESTS, nextRequests);
    return resolvedReq;
  },

  getReceiverProfile(user: User | null): ReceiverProfile {
    const stored = readStorage(
      STORAGE_KEYS.RECEIVER_PROFILE,
      INITIAL_RECEIVER_PROFILE
    );
    if (user && user.role === "receiver") {
      return {
        ...stored,
        userId: user.id,
        name: stored.userId === user.id ? stored.name : user.name,
        organization:
          stored.userId === user.id
            ? stored.organization
            : user.organization || user.name,
      };
    }
    return stored;
  },

  saveReceiverProfile(profile: ReceiverProfile): ReceiverProfile {
    writeStorage(STORAGE_KEYS.RECEIVER_PROFILE, profile);
    return profile;
  },

  getNearbyDonations(profile: ReceiverProfile): Donation[] {
    return this.getDonations()
      .filter((d) => d.status === "Available" && d.remainingQuantity > 0)
      .map((d) => ({
        ...d,
        distanceKm: calculateDistanceKm(profile.coordinates, d.coordinates),
      }))
      .filter((d) => {
        const withinRadius = (d.distanceKm ?? 0) <= profile.preferredRadiusKm;
        const matchesCategory =
          profile.requiredCategories.length === 0 ||
          profile.requiredCategories.includes(d.category);
        return withinRadius && matchesCategory;
      })
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  },
};
