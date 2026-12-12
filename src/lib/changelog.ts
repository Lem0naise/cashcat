export interface Patch {
    version: string;
    date?: string;
    description?: string;
    features?: string[];
    bugfixes?: string[];
}

export interface Minor {
    version: string;
    patches: Patch[];
}

export interface Major {
    version: string;
    minors: Minor[];
}

// Hierarchical changelog data
export const changelog: Major[] = [
    {
        version: "1",
        minors: [{
            version: "0",
            patches: [{
                version: "1.0.0",
                date: "December 12, 2026",
                description: "CashCat 1.0 brings zero-based budgeting, statement imports and your AI assistant together. You can use every core budgeting feature without connecting your bank.",
                features: [
                    "Connect a trusted AI assistant for free, or use a read-only key for spending reports.",
                    "Preview statement imports and check for duplicate payments and transfers before saving.",
                    "Review payments one at a time or correct matching unreviewed payments from the same vendor.",
                    "Split receipts across categories, schedule bills and carry unspent money forward.",
                    "Choose CashTiger for unlimited accounts and advanced analytics at £2.99 a month or £29.99 a year.",
                ],
                bugfixes: [
                    "Load More now shows payments and transfers together without changing the monthly total.",
                    "Fixed sign-in for assistants that use CashCat’s recommended OAuth scopes.",
                ],
            }],
        }],
    },
    {
        version: "0",
        minors: [
            {
                version: "15",
                patches: [{
                    version: "0.15.0",
                    date: "December 12, 2026",
                    description: "The web release leading up to CashCat 1.0.",
                    features: [
                        "Added Connect AI, guided transaction review, recurring payments and split receipts.",
                        "Made CSV imports and CSV or JSON exports unlimited on the free plan.",
                        "Added account balance adjustments and support for up to 1,000 transactions per API import.",
                    ],
                    bugfixes: [
                        "Improved duplicate matching when purchase and settlement dates differ by up to three days.",
                        "Fixed balance calculations for accounts with more than 1,000 transactions.",
                        "Standardised cashcat_get responses to use the data field.",
                    ],
                }],
            },
            {
                version: "14",
                patches: [
                    {
                        version: "0.14.3",
                        date: "March 7, 2026",
                        features: [
                            "Added CashCat mascot!",
                            "Added budget export functionality"
                        ],
                        bugfixes: [
                            "Bento breakdown view improved"
                        ]
                    },
                    {
                        version: "0.14.2",
                        date: "March 6, 2026",
                        features: [
                            "Added CashCat mascot!"
                        ],
                        bugfixes: [
                            "Bento breakdown view improved"
                        ]
                    },
                    {
                        version: "0.14.1",
                        date: "March 4, 2026",
                        features: [
                            "Vendor auto-categorisation",
                            "Share modal for social media"
                        ],
                        bugfixes: [
                            "Fixed bugs"
                        ]
                    },
                    {
                        version: "0.14.0",
                        date: "March 1, 2026",
                        features: [
                            "Vendor name management",
                            "Bulk editing of transactions",
                            "Add vendor name normalisation"
                        ],
                        bugfixes: [
                            "Fixed vendor mapping bugs"
                        ]
                    },

                ]
            },
            {
                version: "13",
                patches: [
                    {
                        version: "0.13.1",
                        date: "February 28, 2026",
                        features: [
                            "CSV import with auto-detection for major bank formats",
                            "Custom vendor and category mappings saved for future imports",
                            "Duplicate detection when importing overlapping date ranges",
                        ],
                        bugfixes: [
                            "Fixed vendor mapping bugs",
                            "Fix CSV import bug"
                        ]
                    },
                    {
                        version: "0.13.0",
                        date: "February 26, 2026",
                        features: [
                            "CSV import with auto-detection for major bank formats",
                            "Custom vendor and category mappings saved for future imports",
                            "Duplicate detection when importing overlapping date ranges",
                            "Money Flow (Sankey) diagram now embedded inline on the Stats page",
                        ],
                        bugfixes: [
                            "Fixed a timezone bug in duplicate detection that could shift the fuzzy date window by one day for users outside UTC",
                            "Fixed CSV amount parsing incorrectly treating values like 1,000,23 as European decimal format",
                        ]
                    }
                ]
            },
            {
                version: "12",
                patches: [
                    {
                        version: "0.12.4",
                        date: "February 25, 2026",
                        features: [

                        ],
                        bugfixes: [
                            "Redirecting for mobile Google login fixed."
                        ]
                    },
                    {
                        version: "0.12.1",
                        date: "February 25, 2026",
                        features: [
                            "Added Google login",
                            "Overhauled desktop transaction view",
                        ],
                        bugfixes: [
                        ]
                    },
                    {
                        version: "0.12.0",
                        date: "February 24, 2026",
                        features: [
                            "Added Pro subscription!",
                            "Added waitlist"
                        ]
                    }
                ]
            },
            {
                version: "11",
                patches: [
                    {
                        version: "0.11.0",
                        date: "February 19, 2026",
                        features: [
                            "Added three Category Goal Types (spending, savings, emergency fund)",
                            "Overhauled onboarding",
                            "Optimised stats loading"
                        ],
                        bugfixes: [
                            "Fixed bugs in assignments"
                        ]
                    }
                ]
            },
            {
                version: "10",
                patches: [
                    {
                        version: "0.10.x", // Keeping as range since original data was aggregated
                        description: "0.10.0 - 0.10.2: Version bumps, padding fixes, and routine bug fixes."
                    }
                ]
            },
            {
                version: "9",
                patches: [
                    {
                        version: "0.9.5",
                        description: "Launched the native Android app and introduced a new, improved stats screen."
                    },
                    {
                        version: "0.9.2",
                        description: "Added a publicly accessible RESTful API, implemented new caching for snappy performance, and added the ability to transfer money between bank accounts."
                    }
                ]
            },
            {
                version: "8",
                patches: [
                    {
                        version: "0.8.8",
                        description: "Added a new 'last reconciled' date for each bank account."
                    },
                    {
                        version: "0.8.0 - 0.8.2",
                        description: "Introduced in-depth statistics, new graphs/charts, and overall UX improvements to the Statistics page."
                    }
                ]
            },
            {
                version: "7",
                patches: [
                    {
                        version: "0.7.4",
                        description: "Launched the official CashCat Discord server."
                    },
                    {
                        version: "0.7.0",
                        description: "Added a brand new documentation knowledgebase."
                    }
                ]
            },
            {
                version: "6",
                patches: [
                    {
                        version: "0.6.0",
                        description: "Introduced a brand new statistics screen and deployed a large collection of UI adjustments."
                    }
                ]
            },
            {
                version: "5",
                patches: [
                    {
                        version: "0.5.5",
                        description: "Added a new Terms of Service and Privacy Policy."
                    },
                    {
                        version: "0.5.3",
                        description: "Implemented a faster vendor autocomplete."
                    },
                    {
                        version: "0.5.0",
                        description: "Added highly requested support for multiple bank accounts."
                    }
                ]
            },
            {
                version: "4",
                patches: [
                    {
                        version: "0.4.0",
                        description: "Shipped a new mobile input modal."
                    }
                ]
            },
            {
                version: "3",
                patches: [
                    {
                        version: "0.3.3",
                        description: "Unveiled a fresh new logo."
                    },
                    {
                        version: "0.3.2",
                        description: "Added a new notes/reminders section and a 'compare with bank' feature."
                    },
                    {
                        version: "0.3.1",
                        description: "Introduced a new monthly summary."
                    },
                    {
                        version: "0.3.0",
                        description: "Upgraded to a smoother rollover system."
                    }
                ]
            },
            {
                version: "2",
                patches: [
                    {
                        version: "0.2.8",
                        description: "Added daily predictions."
                    },
                    {
                        version: "0.2.7",
                        description: "Added a new user feedback form."
                    },
                    {
                        version: "0.2.6",
                        description: "First iteration of the Update Notes block! Introduced an installable PWA for mobile, rollover tracking, and a new collapsible budget UI."
                    }
                ]
            }
        ]
    }
];

// Helper to get the absolute latest version
export const currentVersion: Patch = changelog[0].minors[0].patches[0];
