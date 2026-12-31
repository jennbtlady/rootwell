/**
 * The knowledge base. Plain language for a volunteer treasurer. Each article is a few short
 * sections; a section's `steps` render as a numbered list. Keep these true to the app: when
 * a screen changes, change its article in the same pull request.
 */
export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  topic: "Start here" | "Gifts" | "Donors" | "Thank-yous and reports" | "Connections" | "Your account";
  sections: { heading?: string; text?: string[]; steps?: string[]; link?: { href: string; label: string } }[];
};

export const HELP: HelpArticle[] = [
  {
    slug: "getting-started",
    title: "Getting started",
    summary: "The five things to do first, in about 30 minutes.",
    topic: "Start here",
    sections: [
      { text: ["Open your organization and choose Get set up on the Overview page. It lists each step and ticks it off when it is done. You can do them in any order and stop any time."] },
      {
        heading: "The steps",
        steps: [
          "Add your funds, like General operating or Building. Add campaigns and appeals if you use them.",
          "Choose your gift entry rules: which fields every gift needs.",
          "Bring in your donors with a spreadsheet import, or add a few by hand.",
          "Invite your team.",
          "Write your thank-you letter and email once, so you can reuse them.",
        ],
      },
      { text: ["Want to look around first? The sample organization is full of made-up donors and gifts. Nothing in it is real, and you can remove it when you are done."] },
    ],
  },
  {
    slug: "enter-gifts",
    title: "Entering gifts and posting a batch",
    summary: "Gifts go into a batch, like a deposit slip. An admin posts the batch when it matches the bank.",
    topic: "Gifts",
    sections: [
      {
        steps: [
          "Go to Gifts and choose New batch. Enter the deposit date, and the total and number of checks if you have them.",
          "Add each gift: find the donor, enter the amount, fund, and payment type. The form tells you if a required field is missing.",
          "When the batch total matches the deposit, an owner or admin chooses Post batch. Posted gifts are locked so the books stay right.",
        ],
      },
      { heading: "Made a mistake after posting?", text: ["Posted gifts cannot be edited, so the history stays honest. Ask an admin to add a correcting gift in a new batch. Every change is recorded on the gift's history."] },
    ],
  },
  {
    slug: "import",
    title: "Importing a spreadsheet",
    summary: "Bring donors and gifts over from another system or a spreadsheet.",
    topic: "Donors",
    sections: [
      {
        steps: [
          "Save your spreadsheet as a CSV file. Most programs have this under Save as or Export.",
          "Go to Settings, Imports, and upload the file.",
          "Match each column to a field. Columns you do not need can be skipped.",
          "Review possible duplicates. Choose whether each row is someone already here or someone new.",
          "Commit the import.",
        ],
      },
      { heading: "Changed your mind?", text: ["An import can be rolled back from the Imports page. Everything it added is removed."] },
    ],
  },
  {
    slug: "duplicates",
    title: "Finding and merging duplicates",
    summary: "When the same person is in your records twice.",
    topic: "Donors",
    sections: [
      { text: ["Data health lists pairs that look like the same person, for example the same name and email. Open a pair to compare them side by side."] },
      { steps: ["Choose which details to keep from each record.", "Choose the Merge button. Gifts, notes, and tags move to the record you keep.", "If they are different people, choose These are different people and the pair stops showing."] },
      { heading: "Undo", text: ["A merge can be undone for 30 days from Merge history."] },
    ],
  },
  {
    slug: "thank-yous",
    title: "Thank-you letters and year-end statements",
    summary: "Thank donors in bulk, and send each donor a statement for their taxes.",
    topic: "Thank-yous and reports",
    sections: [
      { text: ["Thank-yous lists every posted gift that has not been thanked yet. Choose gifts and send emails, print letters, or mark them as thanked by phone."] },
      { heading: "Year-end statements", text: ["Each January, go to Thank-yous, Statements. Pick last year and download one PDF with a statement for every donor, or email each donor theirs. Statements show the deductible amount of each gift."] },
    ],
  },
  {
    slug: "events-and-tickets",
    title: "Events and tickets",
    summary: "Sell tickets, collect guests' details, and check people in from a phone.",
    topic: "Connections",
    sections: [
      { steps: ["Switch to Fundraising at the top of the page and open Events.", "Choose New event. Give it a title, a web address and a start time.", "Add tickets. For each one, type the price and the value of what a guest receives, like a $30 meal.", "Add any questions, like T-shirt size. Check On the web, and Save.", "Share the event's link."] },
      { heading: "Receipts", text: ["Each buyer gets their tickets by email and a receipt. The receipt shows the value of what guests receive, so donors know the part that is a tax-deductible gift."] },
      { heading: "At the door", text: ["Open the event's Check-in tab on a phone or tablet. Point the camera at a guest's ticket code and open the link, or search for their name and press Check in."] },
      { heading: "After the event", text: ["The Report tab shows tickets sold, money in, gifts, and how many people came. The Guests tab downloads everyone with their answers."] },
    ],
  },
  {
    slug: "live-auction",
    title: "Running a live auction",
    summary: "Give guests bidder numbers, list the items in order, and record each winner on a tablet.",
    topic: "Connections",
    sections: [
      { steps: ["Open the event and choose the Auction tab. An owner or admin chooses Add a live auction.", "Pick the settings: how winners pay, how bidder numbers are given, and whether a card is required to bid.", "Choose Give every guest a number. Add anyone else by name as they arrive.", "Add the items. Use Up and Down to put them in the order the auctioneer will call them.", "When the auctioneer starts, choose Open bidding."] },
      { heading: "On the night", text: ["The recorder opens the Recorder tab on a tablet. For each item, type the winning bidder number and amount. Check the name that appears, then choose Save and next.", "For fund-a-need, type the level the auctioneer calls, then each paddle number as it goes up. Undo takes a paddle back.", "Bidder numbers also show on the Check-in tab, so the door team can hand out paddles."] },
    ],
  },
  {
    slug: "people-raising-money",
    title: "People raising money for you",
    summary: "Supporters make their own fundraising pages for a walk, a birthday or a memorial.",
    topic: "Connections",
    sections: [
      { steps: ["Add a campaign in Settings, Funds, campaigns, appeals.", "Switch to Fundraising at the top of the page, open Campaigns, and choose the campaign.", "Give it a web address, a story and a goal. Check On the web, and Save.", "Share the campaign's link. Supporters press Start your fundraising page."] },
      { heading: "What supporters see", text: ["Supporters sign up with their own email and password. They see only their own pages: their total, who gave, and messages they can copy to share. They never see your donor records."] },
      { heading: "Teams", text: ["A supporter can start a team or join one. A team's total is the sum of its members' pages."] },
      { heading: "Keeping pages tidy", text: ["Pages go live right away. To look at each one first, check Approve new pages first on the campaign. You can hide any page, and put it back later."] },
      { heading: "Thanking fundraisers", text: ["In the Fundraisers list, choose the number of donors to see who each supporter brought in. New donors are marked, so you can welcome them."] },
    ],
  },
  {
    slug: "online-giving",
    title: "Taking gifts online with Stripe",
    summary: "A giving page that adds each gift to your records for you.",
    topic: "Connections",
    sections: [
      {
        steps: [
          "Go to Settings, Integrations, and choose Connect Stripe. Sign in to Stripe, or make a free account.",
          "Switch to Fundraising at the top of the page, open Giving pages, and make a page. Pick the funds donors can choose and the suggested amounts.",
          "Share the page's link in emails, on social media, or on your website.",
        ],
      },
      {
        heading: "Your look, on your website",
        text: [
          "Settings, Public page look sets your colors, logo and a header photo. Your giving pages use them, and Rootwell appears only as a small note at the bottom. If a color is hard to read, the page tells you what to change.",
          "To put the form right on your own website, open a giving page in Settings and copy the code under Share and embed. In WordPress, add a Custom HTML block and paste it in. Payment still opens on Stripe's secure page.",
        ],
      },
      { heading: "If Stripe needs more information", text: ["Stripe sometimes needs your bank account or other details before it can take gifts. The Stripe card then says Needs more information. Choose Finish setup in Stripe, then come back and choose Check again."] },
      { heading: "What happens next", text: ["Each gift is added for you and matched to the donor if they are already here. When Stripe pays out to your bank, the deposit becomes a batch. Check it against the bank and post it like any other batch."] },
      { heading: "Receipts", text: ["Every online gift gets a receipt by email right away. It counts as your thank-you, so these gifts do not wait on your thank-you list. Change the wording in Settings, Online receipts."] },
      { heading: "Refunds", text: ["When you refund a gift in Stripe, Rootwell adds a matching negative entry on the refund day. The gift itself stays as it was, so last month's books do not change. Your totals go down by the refund, and the refund comes out of the next Stripe deposit batch."] },
      { heading: "Disputes", text: ["If a donor's bank disputes a gift, it shows on Data health with the date to answer by. Answer in Stripe. If the bank sides with the donor, Rootwell reverses the gift the same way as a refund."] },
      { heading: "Monthly donors", text: ["Each monthly receipt has a private link. The donor can change their card or stop the gift there, without an account. You see the change on their record."] },
    ],
  },
  {
    slug: "mailchimp",
    title: "Sending your list to Mailchimp",
    summary: "Keep a Mailchimp audience up to date with names, emails, and tags.",
    topic: "Connections",
    sections: [
      { steps: ["In Mailchimp, make an API key: your profile, then Extras, then API keys.", "In Settings, Integrations, paste the key and choose an audience.", "Choose Sync now whenever you want Mailchimp to catch up."] },
      { text: ["People marked do not email, do not contact, or deceased are kept off the list. Anyone who unsubscribed in Mailchimp stays unsubscribed."] },
    ],
  },
  {
    slug: "quickbooks",
    title: "Sending deposits to QuickBooks",
    summary: "Download posted batches as journal entries for QuickBooks Online.",
    topic: "Connections",
    sections: [
      { steps: ["In Settings, Integrations, enter your bank, fees, and income account names exactly as they appear in QuickBooks.", "Give each fund its own income account under Settings, Funds, if you want.", "Download journal entries for a date range, or from a posted batch.", "In QuickBooks Online, choose Settings, Import data, Journal entries, and pick the file."] },
    ],
  },
  {
    slug: "billing",
    title: "Billing, trials, and if you stop paying",
    summary: "One monthly price, a 30-day free trial, and your data is always yours.",
    topic: "Your account",
    sections: [
      { text: ["Every new organization starts with a 30-day free trial. The owner can subscribe any time under Settings, Billing. Trial days left still count after you subscribe."] },
      { heading: "If a payment fails", text: ["Everything keeps working while Stripe tries the card again. The owner can update the card from Manage billing."] },
      { heading: "If the subscription ends", text: ["Your account becomes read only. You can still see and export everything, but nothing can be added or changed. Restart the subscription to pick up where you left off.", "A read-only account is kept as long as someone on your team signs in now and then. If no one signs in for 12 months, the account and its records are deleted. Everyone on the team gets an email 60, 30, and 7 days before, with a link to download everything."] },
    ],
  },
  {
    slug: "account-continuity",
    title: "If the owner leaves",
    summary: "Make sure the account outlives any one person.",
    topic: "Your account",
    sections: [
      { text: ["Every organization has exactly one owner. The owner can hand the account to another active member from Team, Transfer ownership. Do this before someone leaves, and keep at least one admin besides the owner."] },
      { text: ["The Account page shows who owns the account and lets owners and admins download everything as a set of spreadsheets."] },
    ],
  },
  {
    slug: "security",
    title: "Two-step sign-in and keeping data safe",
    summary: "Why we ask for a code from your phone, and what we do with donor data.",
    topic: "Your account",
    sections: [
      { text: ["Owners and admins use two-step sign-in: a password and a code from an authenticator app. It stops someone who guesses a password from reaching your donors."] },
      {
        heading: "Downloads need it too",
        text: [
          "Anything that takes many donors out of Rootwell at once needs two-step sign-in, whatever your role: report downloads, thank-you letters, year-end statements, the QuickBooks files, Download everything, and board links.",
          "Staff can set it up any time. It takes about two minutes and an authenticator app on your phone. After that, Rootwell asks for a code each time you sign in.",
        ],
        link: { href: "/mfa/enroll?next=/app", label: "Set up two-step sign-in" },
      },
      { text: ["Each organization's data is walled off from every other organization by the database itself. Card numbers never reach us: Stripe handles them."] },
    ],
  },
];

export const TOPICS = ["Start here", "Gifts", "Donors", "Thank-yous and reports", "Connections", "Your account"] as const;
