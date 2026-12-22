// Real road crossings, gateway towns, places to sleep, groceries and outfitters along the Florida Trail.
// Keys are the town miles in data/logistics.json (northbound route miles from the Oasis Visitor Center).
// Sources: the Florida Trail Association's Gateway Community business map and Data Book.
// Prices are rough and for the game. Businesses open and close: verify before a real hike.
//   cross: the road where you leave the trail      to: miles from there to the shops
//   how:   'trail' = the trail goes into town, 'walk' = a reasonable road walk, 'hitch' = ride or long road walk
//   groc:  real grocery stores   hostels: [name, $ a night]   outfit: [shop name, notes]   shuttle: somebody will fetch you
const T = (cross, to, how, groc, hostels, outfit = null, extra = {}) => ({ cross, to, how, groc, hostels, outfit, ...extra });

export const TOWNS = {
  48.03: T('County Road 833 on the Reservation', 0.7, 'walk', ['Big Cypress Trading Post (basics)'], [['Billie Swamp Safari chickee', 80]], null, { name: 'Big Cypress' }),
  98.4: T('US 27, Clewiston', 1, 'walk', ['La Frontera', 'Azteca Mexican Store'], [['The Historic Clewiston Inn', 110], ['Roland Martin Marina and Resort', 95], ['Plaza Travel Inn', 70]], null),
  112.32: T('US 27 at Moore Haven', 0, 'trail', ['Dollar General', 'Becks Food Store', 'Haven Fresh'], [['Rice Motel', 65], ['Uncle Joe’s Motel and Campground', 45]], null),
  122.8: T('State Road 78, Lakeport', 0.6, 'walk', ['small marina store'], [], null),
  144.9: T('State Road 78 at the Kissimmee River', 8.2, 'hitch', ['Publix', 'ALDI'], [['Flamingo Motel', 70], ['Days Inn, Lake Okeechobee', 85], ['Okeechobee KOA', 45]], ['Okeechobee Army Surplus', 'socks, tarps and stories'], { name: 'Okeechobee', shuttle: true }),
  232.3: T('River Ranch Boulevard', 0.1, 'walk', ['Resort general store (partial)'], [['River Ranch resort', 120]], null),
  339.2: T('State Road 50, Christmas', 2.2, 'walk', ['Gas station store'], [], null),
  370.05: T('Central Avenue, Oviedo', 0.1, 'trail', ['Publix'], [['A motel near the mall', 90]], null),
  384.6: T('Cross Seminole Trail, Lake Mary', 0.9, 'walk', ['Publix'], [['A hotel by Interstate 4', 105]], null),
  413.8: T('County Road 42, Paisley', 0.9, 'walk', ['Small country store'], [['Clearwater Lake campground', 12]], null),
  467.9: T('County Road 316 and the forest roads west', 2, 'walk', ['The 88 Store (basics and a cold drink)'], [['Camping behind the 88 Store', 10]], null, { name: 'The 88 Store' }),
  500.2: T('State Road 100, Palatka', 8, 'hitch', ['Publix', 'Winn-Dixie'], [['A motel in Palatka', 75]], null, { shuttle: true }),
  537.82: T('State Road 21, Keystone Heights', 1.8, 'walk', ['Hitchcock’s Market'], [['Gold Head Branch State Park cabins', 65]], null),
  566.4: T('Main Street, Lake Butler', 0, 'trail', ['Spires IGA', 'Dollar General', 'Family Dollar'], [['Camping by Lake Butler', 0]], ['C&S Outdoors', 'boots, bait and advice']),
  626.47: T('US 41, White Springs', 0, 'trail', ['Munchies Food Store', 'Black Bay Seafood'], [['Stephen Foster State Park cabins', 100], ['Stephen Foster State Park campground', 20]], ['American Canoe Adventures', 'canoes for the Suwannee, and shuttles'], { shuttle: true }),
  698.92: T('State Road 53 at Interstate 10', 0.1, 'trail', ['Gas station stores'], [['Madison Campground', 25], ['Jellystone Park, Madison', 45]], null, { name: 'Madison Campground' }),
  754.69: T('US 98 at the Aucilla River', 0.6, 'walk', ['JR’s Aucilla River Store', 'Cracker Trail Country Store'], [], null, { name: 'JR’s Aucilla River Store' }),
  776.75: T('Riverside Drive, St. Marks', 0.1, 'trail', ['Sweet Magnolia General Store'], [['Sweet Magnolia Inn', 120], ['Shell Island Fish Camp', 75], ['T.N.T. Hideaway camping', 15]], ['St. Marks Outfitters', 'on the river']),
  802.9: T('US 98 at Medart', 3.3, 'hitch', ['Winn-Dixie'], [['A motel in Panacea', 80]], null, { name: 'Panacea and Medart' }),
  804.2: T('US 319, Sopchoppy', 6, 'hitch', ['Sopchoppy Grocery'], [['Myron B. Hodge City Park camping', 15]], null),
  879.9: T('State Road 20, Bristol', 0.5, 'walk', ['Dollar General', 'small grocers'], [['Torreya State Park, by shuttle', 20]], null),
  884.3: T('State Road 20, Blountstown', 0.2, 'trail', ['Dollar General', 'Family Dollar', 'Piggly Wiggly'], [['The Airport Motel', 65], ['Panhandle Pioneer Settlement camping', 10]], null),
  897.27: T('County Road 274', 0.5, 'walk', ['Shelton’s Store (basics)'], [], null, { name: 'Shelton’s Store' }),
  952: T('State Road 20, Ebro', 1.1, 'walk', ['Gas station stores'], [['A motel in Ebro', 65]], null),
  981.05: T('US 331', 12.7, 'hitch', ['Publix', 'Winn-Dixie'], [['Hotel DeFuniak', 110]], null, { name: 'DeFuniak Springs', shuttle: true }),
  1032.59: T('US 90, Crestview', 0, 'trail', ['Publix', 'Winn-Dixie'], [['A motel in Crestview', 80]], null),
  1082.9: T('US 98, Navarre', 0.4, 'walk', ['Publix', 'Winn-Dixie'], [['A motel in Navarre', 95]], null),
  1103.13: T('Casino Beach, Pensacola Beach', 0, 'trail', ['Tom Thumb'], [['Paradise Inn', 120], ['Surf and Sand Hotel', 130], ['Fort Pickens Campground', 26]], ['Innerlight Surf and Skate', 'sandals, at last'])
};

// what a visit costs and takes
export const PRICE = { food: 14, meal: 14, moleskin: 7, shuttleBase: 8, shuttlePerMi: 1.4, laundry: 6, shower: 6, pizza: 18, ice: 3 };
export const STORE_ITEMS = [   // outfitter shelf: [id, name, $, effect]
  ['moleskin', 'Moleskin and tape', 8], ['socks', 'Fresh wool socks', 22], ['shoes', 'New trail runners', 140], ['poles', 'Trekking poles', 90],
  ['rain', 'Rain jacket', 130], ['canister', 'Fuel canister and snacks', 12]
];
export const townAt = (m) => TOWNS[m] || null;
