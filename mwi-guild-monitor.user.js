// ==UserScript==
// @name         MWI Guild Monitor
// @namespace    https://github.com/local/mwi-guild-monitor
// @version      0.17.1
// @description  Guild, trial, shrine, and market analytics with manual profile lookup for Milky Way Idle leaders and officers.
// @author       Jack
// @homepageURL  https://github.com/Jalex3722/mwi-guild-monitor
// @supportURL   https://github.com/Jalex3722/mwi-guild-monitor/issues
// @updateURL    https://raw.githubusercontent.com/Jalex3722/mwi-guild-monitor/main/mwi-guild-monitor.user.js
// @downloadURL  https://raw.githubusercontent.com/Jalex3722/mwi-guild-monitor/main/mwi-guild-monitor.user.js
// @match        https://milkywayidle.com/*
// @match        https://www.milkywayidle.com/*
// @match        https://test.milkywayidle.com/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function (factory) {
    "use strict";

    const core = factory();

    if (typeof module === "object" && module.exports) {
        module.exports = core;
    }

    if (typeof window !== "undefined" && typeof document !== "undefined") {
        startGuildMonitor(core);
    }
})(function createCore() {
    "use strict";

    const TOTAL_LEVEL_HRID = "/skills/total_level";
    const SKILL_THRESHOLDS = [100, 125, 150];
    const TOTAL_LEVEL_THRESHOLDS = [1500, 1800, 2000];
    const SKILL_DISPLAY_ORDER = [
        TOTAL_LEVEL_HRID,
        "/skills/milking", "/skills/foraging", "/skills/woodcutting", "/skills/cheesesmithing",
        "/skills/crafting", "/skills/tailoring", "/skills/cooking", "/skills/brewing",
        "/skills/alchemy", "/skills/enhancing", "/skills/combat", "/skills/stamina",
        "/skills/intelligence", "/skills/attack", "/skills/defense", "/skills/melee",
        "/skills/ranged", "/skills/magic",
    ];
    const GUILD_BUILDING_ORDER = [
        "guild_hall", "builders_hall", "treasury", "archives",
        "skilling_encampment", "combat_encampment", "dairy_barn", "garden",
        "log_shed", "forge", "workshop", "sewing_parlor",
        "kitchen", "brewery", "laboratory", "observatory",
        "dining_room", "library", "dojo", "armory",
        "gym", "archery_range", "mystical_study",
    ].map((name) => `/guild_buildings/${name}`);
    const GUILD_SHRINE_ORDER = ["/guild_shrines/force", "/guild_shrines/tempo", "/guild_shrines/spirit", "/guild_shrines/rarity", "/guild_shrines/scholar"];
    const SKILL_EMOJIS = {
        "/skills/total_level": "🏅",
        "/skills/labyrinth": "🌀",
        "/skills/milking": "🥛",
        "/skills/foraging": "🍄",
        "/skills/woodcutting": "🌳",
        "/skills/mining": "⛏️",
        "/skills/cheesesmithing": "🧀",
        "/skills/crafting": "🪛",
        "/skills/tailoring": "👕",
        "/skills/cooking": "🧑‍🍳",
        "/skills/brewing": "🍵",
        "/skills/alchemy": "⚛️",
        "/skills/enhancing": "🔍",
        "/skills/attack": "🗡️",
        "/skills/defense": "🛡️",
        "/skills/melee": "👊",
        "/skills/ranged": "🏹",
        "/skills/magic": "🪄",
        "/skills/stamina": "❤️",
        "/skills/intelligence": "🧠",
        "/skills/combat": "⚔️",
    };
    const DAY_MS = 86_400_000;
    const WEEK_MS = 7 * DAY_MS;
    const AURA_DEFINITIONS = [
        { hrid: "/abilities/speed_aura", name: "Speed Aura", kind: "aura", scalingSkillHrid: "/skills/attack" },
        { hrid: "/abilities/guardian_aura", name: "Guardian Aura", kind: "aura", scalingSkillHrid: "/skills/defense" },
        { hrid: "/abilities/fierce_aura", name: "Fierce Aura", kind: "aura", scalingSkillHrid: "/skills/melee" },
        { hrid: "/abilities/critical_aura", name: "Critical Aura", kind: "aura", scalingSkillHrid: "/skills/ranged" },
        { hrid: "/abilities/mystic_aura", name: "Mystic Aura", kind: "aura", scalingSkillHrid: "/skills/magic" },
    ];
    const UTILITY_DEFINITIONS = [
        { hrid: "/abilities/insanity", name: "Insanity", kind: "utility", scalingSkillHrid: "" },
        { hrid: "/abilities/revive", name: "Revive", kind: "utility", scalingSkillHrid: "" },
    ];
    const SPECIAL_ABILITY_DEFINITIONS = [...AURA_DEFINITIONS, ...UTILITY_DEFINITIONS];

    function asObject(value) {
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    }

    function normalizeName(value) {
        return String(value || "").trim().toLocaleLowerCase();
    }

    function firstDefined(source, keys, fallback = null) {
        for (const key of keys) {
            if (source && source[key] !== undefined && source[key] !== null) {
                return source[key];
            }
        }
        return fallback;
    }

    function prettifyHrid(hrid) {
        const tail = String(hrid || "").split("/").filter(Boolean).pop() || "Unknown";
        return tail
            .split("_")
            .filter(Boolean)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" ");
    }

    function getSkillName(hrid, skillDetails = {}) {
        const detail = skillDetails[hrid] || {};
        return detail.name || detail.displayName || prettifyHrid(hrid);
    }

    function getSkillEmoji(hrid) {
        return Object.prototype.hasOwnProperty.call(SKILL_EMOJIS, hrid) ? SKILL_EMOJIS[hrid] : "✦";
    }

    function compareSkillsByDisplayOrder(left, right) {
        const leftIndex = SKILL_DISPLAY_ORDER.indexOf(left.skillHrid);
        const rightIndex = SKILL_DISPLAY_ORDER.indexOf(right.skillHrid);
        return (leftIndex < 0 ? SKILL_DISPLAY_ORDER.length : leftIndex) - (rightIndex < 0 ? SKILL_DISPLAY_ORDER.length : rightIndex)
            || left.name.localeCompare(right.name);
    }

    function compareGuildStructureOrder(left, right, order) {
        const leftHrid = left.shrineTypeHrid || left.hrid;
        const rightHrid = right.shrineTypeHrid || right.hrid;
        const leftOrder = order.indexOf(leftHrid);
        const rightOrder = order.indexOf(rightHrid);
        return (leftOrder < 0 ? order.length : leftOrder) - (rightOrder < 0 ? order.length : rightOrder) || left.name.localeCompare(right.name);
    }

    function compareGuildShrines(left, right) {
        return compareGuildStructureOrder(left, right, GUILD_SHRINE_ORDER);
    }

    function compareGuildBuildings(left, right) {
        return compareGuildStructureOrder(left, right, GUILD_BUILDING_ORDER);
    }

    function median(values) {
        const sorted = values.map(Number).filter(Number.isFinite).sort((left, right) => left - right);
        if (!sorted.length) return null;
        const middle = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    function normalizeSkills(skills) {
        if (!Array.isArray(skills)) return [];

        return skills
            .map((skill) => {
                const hrid = firstDefined(skill, ["skillHrid", "hrid", "skillHRID"], "");
                const level = Number(firstDefined(skill, ["level", "skillLevel"], NaN));
                const experience = Number(firstDefined(skill, ["experience", "xp"], 0));

                if (!hrid || !Number.isFinite(level)) return null;

                return {
                    skillHrid: String(hrid),
                    level,
                    experience: Number.isFinite(experience) ? experience : 0,
                };
            })
            .filter(Boolean);
    }

    function getProfileIdentity(profile) {
        const sharable = asObject(profile && profile.sharableCharacter);
        const firstSkill = Array.isArray(profile && profile.characterSkills) ? profile.characterSkills[0] || {} : {};
        const id = firstDefined(
            profile,
            ["characterID", "characterId", "id"],
            firstDefined(sharable, ["id", "characterID", "characterId"], firstDefined(firstSkill, ["characterID", "characterId"], null)),
        );
        const name = firstDefined(profile, ["characterName", "name"], firstDefined(sharable, ["name"], ""));

        return {
            id: id === null || id === undefined ? "" : String(id),
            name: String(name || "").trim(),
        };
    }

    function normalizeProfile(profile, capturedAt = Date.now()) {
        const identity = getProfileIdentity(profile);
        const skills = normalizeSkills(profile && profile.characterSkills);
        if ((!identity.id && !identity.name) || skills.length === 0) return null;

        const sharable = asObject(profile && profile.sharableCharacter);
        const combatLevel = [profile && profile.combatLevel, profile && profile.combat_level, sharable.combatLevel, sharable.combat_level]
            .map(Number)
            .find((level) => Number.isFinite(level) && level > 0);
        if (combatLevel !== undefined) {
            const combatSkill = skills.find((skill) => skill.skillHrid === "/skills/combat");
            if (combatSkill) combatSkill.level = combatLevel;
            else skills.push({ skillHrid: "/skills/combat", level: combatLevel, experience: 0 });
        }

        return {
            id: identity.id,
            name: identity.name,
            capturedAt,
            skills,
        };
    }

    function normalizeRoster(guildCharacterMap, guildSharableCharacterMap) {
        const guildCharacters = asObject(guildCharacterMap);
        const sharableCharacters = asObject(guildSharableCharacterMap);
        const keys = new Set([...Object.keys(guildCharacters), ...Object.keys(sharableCharacters)]);

        return [...keys]
            .map((key) => {
                const guildCharacter = asObject(guildCharacters[key]);
                const sharable = asObject(sharableCharacters[key]);
                const id = firstDefined(
                    guildCharacter,
                    ["characterID", "characterId", "id"],
                    firstDefined(sharable, ["characterID", "characterId", "id"], key),
                );
                const name = firstDefined(sharable, ["name"], firstDefined(guildCharacter, ["name", "characterName"], `Member ${id}`));

                return {
                    id: String(id),
                    name: String(name || `Member ${id}`),
                    role: String(firstDefined(guildCharacter, ["role", "guildRole", "guildRoleHrid", "roleHrid"], "member")),
                    status: String(firstDefined(guildCharacter, ["status", "guildStatus"], "joined")),
                    experience: Number(firstDefined(guildCharacter, ["experience", "guildExperience"], 0)) || 0,
                    weeklyExperience: Number(firstDefined(guildCharacter, ["weeklyExperience", "weeklyGuildExperience"], 0)) || 0,
                    isOnline: Boolean(firstDefined(sharable, ["isOnline", "online"], false)),
                    lastActiveAt: firstDefined(sharable, ["inactiveTime", "lastOfflineTime"], firstDefined(guildCharacter, ["lastActiveAt", "lastOnlineAt", "updatedAt"], null)),
                    actionType: String(firstDefined(sharable, ["actionType"], "")),
                    hideOnlineStatus: Boolean(firstDefined(sharable, ["hideOnlineStatus"], false)),
                    joinedAt: firstDefined(guildCharacter, ["joinTime", "joinedAt", "createdAt"], null),
                    signedUpSkillingTrialHrid: String(firstDefined(guildCharacter, ["signedUpSkillingTrialHrid"], "")),
                    signedUpCombatTrialHrid: String(firstDefined(guildCharacter, ["signedUpCombatTrialHrid"], "")),
                    signedUpCombatRoleHrid: String(firstDefined(guildCharacter, ["signedUpCombatRoleHrid"], "")),
                    signupWeekStartAt: firstDefined(guildCharacter, ["signupWeekStartAt"], null),
                };
            })
            .filter((member) => !member.status || member.status === "joined")
            .sort((left, right) => left.name.localeCompare(right.name));
    }

    function matchProfilesToRoster(roster, profiles) {
        const byId = new Map();
        const byName = new Map();

        Object.values(asObject(profiles)).forEach((profile) => {
            if (!profile) return;
            if (profile.id) byId.set(String(profile.id), profile);
            if (profile.name) byName.set(normalizeName(profile.name), profile);
        });

        return roster.map((member) => ({
            ...member,
            profile: byId.get(String(member.id)) || byName.get(normalizeName(member.name)) || null,
        }));
    }

    function aggregateGuild(roster, profiles, skillDetails = {}) {
        const members = matchProfilesToRoster(roster, profiles);
        const coveredMembers = members.filter((member) => member.profile && member.profile.skills.length > 0);
        const skillRows = new Map();

        coveredMembers.forEach((member) => {
            member.profile.skills.forEach((skill) => {
                if (!skillRows.has(skill.skillHrid)) {
                    skillRows.set(skill.skillHrid, []);
                }
                skillRows.get(skill.skillHrid).push({
                    memberId: member.id,
                    memberName: member.name,
                    level: skill.level,
                    experience: skill.experience,
                });
            });
        });

        const skills = [...skillRows.entries()]
            .map(([skillHrid, entries]) => {
                const total = entries.reduce((sum, entry) => sum + entry.level, 0);
                const minLevel = Math.min(...entries.map((entry) => entry.level));
                const maxLevel = Math.max(...entries.map((entry) => entry.level));
                const minMembers = entries.filter((entry) => entry.level === minLevel).map((entry) => entry.memberName);
                const maxMembers = entries.filter((entry) => entry.level === maxLevel).map((entry) => entry.memberName);
                const thresholds = skillHrid === TOTAL_LEVEL_HRID ? [...SKILL_THRESHOLDS, ...TOTAL_LEVEL_THRESHOLDS] : SKILL_THRESHOLDS;
                const thresholdCounts = Object.fromEntries(thresholds.map((threshold) => {
                    const members = entries
                        .filter((entry) => entry.level > threshold)
                        .sort((left, right) => right.level - left.level || left.memberName.localeCompare(right.memberName));
                    return [threshold, {
                        count: members.length,
                        members: members.map((entry) => ({
                            memberId: entry.memberId,
                            memberName: entry.memberName,
                            level: entry.level,
                        })),
                    }];
                }));

                return {
                    skillHrid,
                    name: getSkillName(skillHrid, skillDetails),
                    average: entries.length ? total / entries.length : 0,
                    median: median(entries.map((entry) => entry.level)),
                    minLevel,
                    maxLevel,
                    minMembers,
                    maxMembers,
                    thresholdCounts,
                    sampleSize: entries.length,
                };
            })
            .sort((left, right) => {
                if (left.skillHrid === TOTAL_LEVEL_HRID) return -1;
                if (right.skillHrid === TOTAL_LEVEL_HRID) return 1;
                return left.name.localeCompare(right.name);
            });

        return {
            memberCount: members.length,
            coveredCount: coveredMembers.length,
            coverage: members.length ? coveredMembers.length / members.length : 0,
            members,
            skills,
            missingMembers: members.filter((member) => !member.profile),
        };
    }

    function parseJsonObject(value) {
        if (!value) return {};
        if (typeof value === "object" && !Array.isArray(value)) return value;
        try {
            return asObject(JSON.parse(value));
        } catch (_error) {
            return {};
        }
    }

    function toTimestamp(value) {
        if (value === null || value === undefined || value === "") return null;
        if (typeof value === "number") return value < 10_000_000_000 ? value * 1000 : value;
        const numeric = Number(value);
        if (Number.isFinite(numeric) && String(value).trim() !== "") {
            return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
        }
        const parsed = new Date(value).getTime();
        return Number.isFinite(parsed) ? parsed : null;
    }

    function currentGuildWeekStart(timestamp = Date.now()) {
        const date = new Date(timestamp);
        const midnightUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
        return midnightUtc - ((date.getUTCDay() - 5 + 7) % 7) * DAY_MS;
    }

    function resolveGuildWeekStart(guild, now = Date.now()) {
        const value = firstDefined(guild, ["currentWeekStartAt", "weekStartAt", "trialWeekStartAt"], null);
        return toTimestamp(value) ?? currentGuildWeekStart(now);
    }

    const HOUR_MS = 3_600_000;
    const TRIAL_RUN_MS = 2 * HOUR_MS; // skilling trial hour, then the combat trial hour
    const REMINDER_LEAD_MS = DAY_MS;

    // The game sends the guild's trial start as whole hours (0-23) after the guild week starts
    // (`guild.trialScheduleHourOffset`, or `guildTrialScheduleHourOffset` on guild updates).
    function parseTrialScheduleHourOffset(value) {
        if (typeof value !== "number" && typeof value !== "string") return null;
        if (typeof value === "string" && !value.trim()) return null;
        const hours = Number(value);
        return Number.isInteger(hours) && hours >= 0 && hours < 24 ? hours : null;
    }

    function resolveTrialSchedule(guild, scheduleHourOffset = null, now = Date.now()) {
        const hourOffset = parseTrialScheduleHourOffset(firstDefined(guild, ["trialScheduleHourOffset", "guildTrialScheduleHourOffset"], null))
            ?? parseTrialScheduleHourOffset(scheduleHourOffset);
        if (hourOffset === null) {
            return { known: false, hourOffset: null, startAt: null, reminderOpensAt: null, inProgress: false, remindersOpen: true };
        }
        let startAt = resolveGuildWeekStart(guild, now) + hourOffset * HOUR_MS;
        while (startAt + TRIAL_RUN_MS <= now) startAt += WEEK_MS;
        while (startAt - WEEK_MS + TRIAL_RUN_MS > now) startAt -= WEEK_MS;
        // Reminders open 24 hours before the start, but never before that trial's guild week begins.
        const reminderOpensAt = Math.max(startAt - REMINDER_LEAD_MS, startAt - hourOffset * HOUR_MS);
        return {
            known: true,
            hourOffset,
            startAt,
            reminderOpensAt,
            inProgress: now >= startAt,
            remindersOpen: now >= reminderOpensAt && now < startAt,
        };
    }

    function isCurrentSignup(member, guildWeekStartAt, now = Date.now()) {
        if (!member || !member.signupWeekStartAt) return true;
        const signupStart = toTimestamp(member.signupWeekStartAt);
        const guildStart = toTimestamp(guildWeekStartAt);
        if (signupStart === null) return true;
        if (guildStart !== null) return signupStart === guildStart;
        return signupStart === currentGuildWeekStart(now);
    }

    function getOfflineDurationMs(member, now = Date.now()) {
        if (!member || member.isOnline || member.hideOnlineStatus) return null;
        const lastActiveAt = toTimestamp(member.lastActiveAt);
        if (lastActiveAt === null || lastActiveAt > now) return null;
        return now - lastActiveAt;
    }

    function recordWeeklyTrialParticipation(history, aggregate, weekStartAt, observedAt = Date.now()) {
        const normalizedHistory = { ...asObject(history) };
        const weekStart = toTimestamp(weekStartAt) ?? currentGuildWeekStart(observedAt);
        const key = String(weekStart);
        const previous = asObject(normalizedHistory[key]);
        const previousMembers = asObject(previous.members);
        const members = { ...previousMembers };

        aggregate.members.forEach((member) => {
            const active = isCurrentSignup(member, weekStart, observedAt);
            members[String(member.id)] = {
                memberName: member.name,
                signedSkilling: active && Boolean(member.signedUpSkillingTrialHrid),
                signedCombat: active && Boolean(member.signedUpCombatTrialHrid),
                observedAt,
            };
        });

        normalizedHistory[key] = {
            ...previous,
            weekStartAt: weekStart,
            observedAt,
            members,
        };

        return Object.fromEntries(Object.entries(normalizedHistory)
            .sort(([left], [right]) => Number(left) - Number(right))
            .slice(-12));
    }

    function recordWeeklyTrialResults(history, currentTrialsData, weeklyTrialSet, weekStartAt, observedAt = Date.now()) {
        const data = parseJsonObject(currentTrialsData);
        if (!Object.keys(data).length) return asObject(history);
        const normalizedHistory = { ...asObject(history) };
        const weekStart = toTimestamp(weekStartAt) ?? currentGuildWeekStart(observedAt);
        const key = String(weekStart);
        const previous = asObject(normalizedHistory[key]);
        const previousResults = asObject(previous.results);
        const results = { ...previousResults };
        const points = asObject(data.points);

        for (const kind of ["skilling", "combat"]) {
            const trialState = asObject(data[kind]);
            const parties = asObject(trialState.parties);
            const configuredHrids = kind === "skilling" ? weeklyTrialSet && weeklyTrialSet.skillHrids : weeklyTrialSet && weeklyTrialSet.combatHrids;
            const hrids = new Set([...(Array.isArray(configuredHrids) ? configuredHrids : []), ...Object.keys(parties)]);
            for (const hrid of hrids) {
                const party = asObject(parties[hrid]);
                const prior = asObject(results[hrid]);
                const highestTier = Number(party.highestTier);
                const trialPoints = Number(points[hrid]);
                results[hrid] = {
                    kind,
                    status: String(trialState.status || prior.status || ""),
                    highestTier: Math.max(Number(prior.highestTier) || 0, Number.isFinite(highestTier) ? highestTier : 0),
                    points: Math.max(Number(prior.points) || 0, Number.isFinite(trialPoints) ? trialPoints : 0),
                    done: Boolean(party.done || prior.done),
                    observedAt,
                };
            }
        }

        normalizedHistory[key] = { ...previous, weekStartAt: weekStart, results };
        return Object.fromEntries(Object.entries(normalizedHistory)
            .sort(([left], [right]) => Number(left) - Number(right))
            .slice(-12));
    }

    function getTrialResultPoints(result) {
        if (!result || !result.status || result.status === "scheduled" || result.points === null || result.points === undefined || result.points === "") return null;
        const points = Number(result.points);
        return Number.isFinite(points) && points >= 0 ? points : null;
    }

    function getWeeklyTrialPointsTotal(results) {
        const points = Object.values(asObject(results)).map(getTrialResultPoints).filter(Number.isFinite);
        return points.length ? points.reduce((total, value) => total + value, 0) : null;
    }

    // A finished week counts as missed only when the member was seen without a signup late in that week
    // (the last day before the next week starts). Weeks this browser did not watch stay unknown.
    function getWeekTrialStatus(history, weekStartAt, memberId) {
        const weekStart = toTimestamp(weekStartAt);
        if (weekStart === null) return "unknown";
        const week = asObject(history)[String(weekStart)];
        const member = week && asObject(week.members)[String(memberId)];
        if (!member) return "unknown";
        if (member.signedSkilling || member.signedCombat) return "participated";
        const lastObservedAt = toTimestamp(member.observedAt ?? week.observedAt);
        return lastObservedAt !== null && lastObservedAt >= weekStart + 6 * DAY_MS ? "missed" : "unknown";
    }

    function getPreviousWeekTrialStatus(history, currentWeekStartAt, memberId) {
        const currentWeekStart = toTimestamp(currentWeekStartAt);
        if (currentWeekStart === null) return "unknown";
        return getWeekTrialStatus(history, currentWeekStart - WEEK_MS, memberId);
    }

    // Look back up to 7 finished weeks (as far as this browser has records) and flag 3+ misses.
    const RECENT_TRIAL_WEEKS = 7;
    const RECENT_TRIAL_MISS_LIMIT = 3;

    // Trial attendance over the last finished weeks (the current week is still open, so it is not counted).
    function getRecentTrialRecord(history, currentWeekStartAt, memberId, weeks = RECENT_TRIAL_WEEKS) {
        const currentWeekStart = toTimestamp(currentWeekStartAt);
        const statuses = currentWeekStart === null ? Array(weeks).fill("unknown")
            : Array.from({ length: weeks }, (_, index) => getWeekTrialStatus(history, currentWeekStart - (index + 1) * WEEK_MS, memberId));
        const missed = statuses.filter((status) => status === "missed").length;
        const participated = statuses.filter((status) => status === "participated").length;
        return {
            weeks,
            statuses,
            missed,
            participated,
            known: missed + participated,
            flagged: missed >= RECENT_TRIAL_MISS_LIMIT,
        };
    }

    function buildMemberTracking(aggregate, history = {}, currentWeekStartAt = null, now = Date.now()) {
        const weekStart = toTimestamp(currentWeekStartAt) ?? currentGuildWeekStart(now);
        return aggregate.members.map((member) => {
            const offlineDurationMs = getOfflineDurationMs(member, now);
            return {
                memberId: member.id,
                memberName: member.name,
                offlineDurationMs,
                offlineThreeDays: offlineDurationMs !== null && offlineDurationMs >= 3 * DAY_MS,
                previousWeekStatus: getPreviousWeekTrialStatus(history, weekStart, member.id),
                recentTrials: getRecentTrialRecord(history, weekStart, member.id),
            };
        });
    }

    function positiveNumber(value) {
        const number = Number(value);
        return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function getItemName(itemHrid, itemDetails = {}) {
        const detail = asObject(itemDetails)[itemHrid] || {};
        return detail.name || detail.displayName || prettifyHrid(itemHrid);
    }

    function getMarketLevelRecord(marketData, itemHrid) {
        const root = asObject(marketData);
        const records = asObject((root.marketData || root)[itemHrid]);
        return records[0] || records["0"] || null;
    }

    function getMarketItemValue(marketItemValues, itemHrid) {
        const records = asObject(asObject(marketItemValues)[itemHrid]);
        return positiveNumber(records[0] ?? records["0"]);
    }

    function getMarketQuote(itemHrid, marketData = {}, marketItemValues = {}) {
        const record = getMarketLevelRecord(marketData, itemHrid) || {};
        const ask = positiveNumber(record.a ?? record.ask);
        const bid = positiveNumber(record.b ?? record.bid);
        const fair = positiveNumber(record.p ?? record.averagePrice) || getMarketItemValue(marketItemValues, itemHrid);
        const unitPrice = ask || fair || bid;
        return {
            ask,
            bid,
            fair,
            unitPrice,
            source: ask ? "ask" : fair ? "fair" : bid ? "bid" : "unavailable",
        };
    }

    function getGuildBuffLevel(guildBuffLevels, guildBuffHrid) {
        const record = asObject(guildBuffLevels)[guildBuffHrid];
        const value = record && typeof record === "object" ? record.level ?? record.currentLevel : record;
        const level = Number(value);
        return Number.isSafeInteger(level) && level > 0 ? level : 0;
    }

    function extractGuildBuffLevels(payload, existing = {}) {
        const preferredKeys = ["characterGuildBuffMap", "characterGuildBuffDict", "characterGuildBuffs", "characterGuildBuffLevelMap", "characterGuildBuffLevelDict"];
        const fallbackKeys = ["guildBuffLevelMap", "guildBuffLevelDict", "guildBuffLevels", "guildBuffMap", "guildBuffDict"];
        const preferred = [];
        const fallback = [];
        const pending = [{ value: payload, depth: 0 }];
        const visited = new Set();
        let scanned = 0;

        while (pending.length && scanned < 400) {
            const { value, depth } = pending.pop();
            if (!value || typeof value !== "object" || visited.has(value) || depth > 6) continue;
            visited.add(value);
            scanned += 1;
            preferredKeys.forEach((key) => {
                if (value[key] && typeof value[key] === "object") preferred.push(value[key]);
            });
            fallbackKeys.forEach((key) => {
                if (value[key] && typeof value[key] === "object") fallback.push(value[key]);
            });
            Object.values(value).forEach((child) => {
                if (child && typeof child === "object") pending.push({ value: child, depth: depth + 1 });
            });
        }

        return [...fallback, ...preferred].reduce((levels, candidate) => {
            const entries = Array.isArray(candidate)
                ? candidate.map((record, index) => [record && (record.guildBuffHrid || record.hrid) || String(index), record])
                : Object.entries(candidate);
            entries.forEach(([hrid, record]) => {
                if (hrid) levels[hrid] = record;
            });
            return levels;
        }, { ...asObject(existing) });
    }

    function extractEconomyDefinitions(payload) {
        const pending = [payload];
        const visited = new Set();
        let itemDetails = {};
        let guildBuffDetails = {};
        let guildBuildingDetails = {};
        let guildShrineDetails = {};
        let leaderboardTypeDetails = {};
        let levelExperienceTable = [];

        while (pending.length && visited.size < 24) {
            const raw = pending.shift();
            const value = typeof raw === "string" ? parseJsonObject(raw) : asObject(raw);
            if (!Object.keys(value).length || visited.has(value)) continue;
            visited.add(value);
            const itemMap = asObject(value.itemDetailMap);
            const buffMap = asObject(value.guildBuffDetailMap);
            const items = Object.keys(itemMap).length ? itemMap : asObject(value.itemDetailDict);
            const buffs = Object.keys(buffMap).length ? buffMap : asObject(value.guildBuffDetailDict);
            if (Object.keys(items).length) itemDetails = items;
            if (Object.keys(buffs).length) guildBuffDetails = buffs;
            const buildingMap = asObject(value.guildBuildingDetailMap);
            const shrineMap = asObject(value.guildShrineDetailMap);
            const typeMap = asObject(value.leaderboardTypeDetailMap);
            const buildings = Object.keys(buildingMap).length ? buildingMap : asObject(value.guildBuildingDetailDict);
            const shrines = Object.keys(shrineMap).length ? shrineMap : asObject(value.guildShrineDetailDict);
            const types = Object.keys(typeMap).length ? typeMap : asObject(value.leaderboardTypeDetailDict);
            if (Object.keys(buildings).length) guildBuildingDetails = buildings;
            if (Object.keys(shrines).length) guildShrineDetails = shrines;
            if (Object.keys(types).length) leaderboardTypeDetails = types;
            if (Array.isArray(value.levelExperienceTable) && value.levelExperienceTable.length) levelExperienceTable = value.levelExperienceTable;
            ["data", "payload", "message", "initClientData", "clientData", "gameData"].forEach((key) => {
                if (value[key]) pending.push(value[key]);
            });
        }

        return { itemDetails, guildBuffDetails, guildBuildingDetails, guildShrineDetails, leaderboardTypeDetails, levelExperienceTable };
    }

    function analyzeGuildEconomy({
        itemDetails = {},
        guildBuffDetails = {},
        guildBuffLevels = {},
        marketData = {},
        marketItemValues = {},
        iconTargetItemHrid = "",
    } = {}) {
        const creditGroups = new Map();
        const guildTokenRoutes = [];
        const details = asObject(itemDetails);

        Object.entries(details).forEach(([fallbackHrid, rawDetail]) => {
            const detail = rawDetail || {};
            const itemHrid = detail.hrid || detail.itemHrid || fallbackHrid;
            const conversions = Array.isArray(detail.guildCreditConversions) ? detail.guildCreditConversions : [];
            conversions.forEach((conversion) => {
                const creditHrid = conversion && conversion.creditItemHrid;
                const creditCount = positiveNumber(conversion && conversion.creditCount);
                if (!creditHrid || !creditCount) return;
                if (!creditGroups.has(creditHrid)) {
                    creditGroups.set(creditHrid, {
                        creditHrid,
                        creditName: getItemName(creditHrid, details),
                        options: [],
                    });
                }

                if (itemHrid === "/items/guild_token") {
                    const guildTokenCount = positiveNumber(conversion.guildTokenCount ?? conversion.itemCount);
                    if (guildTokenCount) guildTokenRoutes.push({ creditHrid, creditCount, guildTokenCount });
                    return;
                }

                const itemCount = positiveNumber(conversion.itemCount);
                if (!itemCount) return;
                const quote = getMarketQuote(itemHrid, marketData, marketItemValues);
                creditGroups.get(creditHrid).options.push({
                    itemHrid,
                    itemName: getItemName(itemHrid, details),
                    itemCount,
                    creditCount,
                    ...quote,
                    available: quote.unitPrice > 0,
                    totalCost: quote.unitPrice > 0 ? quote.unitPrice * itemCount : null,
                    costPerCredit: quote.unitPrice > 0 ? quote.unitPrice * itemCount / creditCount : null,
                });
            });
        });

        const credits = [...creditGroups.values()].map((group) => {
            group.options.sort((left, right) => {
                if (left.available !== right.available) return left.available ? -1 : 1;
                return (left.costPerCredit ?? Number.POSITIVE_INFINITY) - (right.costPerCredit ?? Number.POSITIVE_INFINITY) || left.itemName.localeCompare(right.itemName);
            });
            return { ...group, bestOption: group.options.find((option) => option.available) || null };
        }).sort((left, right) => left.creditName.localeCompare(right.creditName));

        const iconCredit = credits.find((credit) => credit.options.some((option) => option.itemHrid === iconTargetItemHrid));
        const iconOption = iconCredit?.options.find((option) => option.itemHrid === iconTargetItemHrid);
        const bestIconOption = iconCredit?.bestOption;
        const extraCoinsPerCredit = Number.isFinite(iconOption?.costPerCredit) && Number.isFinite(bestIconOption?.costPerCredit)
            ? Math.max(0, iconOption.costPerCredit - bestIconOption.costPerCredit) : null;
        const iconTarget = iconOption ? {
            creditHrid: iconCredit.creditHrid,
            creditName: iconCredit.creditName,
            option: iconOption,
            bestOption: bestIconOption,
            extraCoinsPerCredit,
            extraPercent: extraCoinsPerCredit !== null && bestIconOption.costPerCredit > 0
                ? extraCoinsPerCredit / bestIconOption.costPerCredit * 100 : null,
        } : null;

        const creditValues = Object.fromEntries(credits.map((group) => [group.creditHrid, group.bestOption ? group.bestOption.costPerCredit : null]));
        const valuedTokenRoutes = guildTokenRoutes.map((route) => {
            const creditValue = creditValues[route.creditHrid];
            return {
                ...route,
                creditName: getItemName(route.creditHrid, details),
                valuePerGuildToken: Number.isFinite(creditValue) ? creditValue * route.creditCount / route.guildTokenCount : null,
            };
        }).sort((left, right) => (right.valuePerGuildToken ?? -1) - (left.valuePerGuildToken ?? -1));
        const guildTokenValue = valuedTokenRoutes.find((route) => Number.isFinite(route.valuePerGuildToken))?.valuePerGuildToken ?? null;

        const shrines = Object.entries(asObject(guildBuffDetails)).map(([fallbackHrid, rawDetail]) => {
            const detail = rawDetail || {};
            const guildBuffHrid = detail.guildBuffHrid || detail.hrid || fallbackHrid;
            const linkedShrineHrid = [detail.guildShrineHrid, detail.shrineHrid, detail.guildBuildingHrid]
                .find((hrid) => typeof hrid === "string" && hrid.startsWith("/guild_shrines/"));
            const shrineTypeHrid = linkedShrineHrid || `/guild_shrines/${String(guildBuffHrid).split("/").pop().replace(/_(combat|skilling)$/, "")}`;
            const currentLevel = getGuildBuffLevel(guildBuffLevels, guildBuffHrid);
            let cumulativeCost = 0;
            let cumulativeKnown = true;
            const levels = Object.entries(detail.levelCosts || {})
                .map(([levelKey, cost]) => ({ level: Number(levelKey), cost }))
                .filter((entry) => Number.isSafeInteger(entry.level) && entry.level > 0 && entry.cost)
                .sort((left, right) => left.level - right.level)
                .map(({ level, cost }) => {
                    const guildTokenCost = positiveNumber(cost.guildTokenCost);
                    const creditCosts = (Array.isArray(cost.creditCosts) ? cost.creditCosts : []).map((creditCost) => {
                        const count = positiveNumber(creditCost && creditCost.count);
                        const itemHrid = creditCost && creditCost.itemHrid;
                        const unitCoinCost = itemHrid ? creditValues[itemHrid] : null;
                        return {
                            itemHrid,
                            itemName: getItemName(itemHrid, details),
                            count,
                            unitCoinCost,
                            coinCost: count && Number.isFinite(unitCoinCost) ? count * unitCoinCost : null,
                        };
                    }).filter((entry) => entry.count);
                    const guildTokenCoinCost = guildTokenCost && Number.isFinite(guildTokenValue) ? guildTokenCost * guildTokenValue : guildTokenCost ? null : 0;
                    const components = [guildTokenCoinCost, ...creditCosts.map((entry) => entry.coinCost)];
                    const known = components.every(Number.isFinite);
                    const incrementalCost = known ? components.reduce((sum, value) => sum + value, 0) : null;
                    if (cumulativeKnown && known) cumulativeCost += incrementalCost;
                    else cumulativeKnown = false;
                    return {
                        level,
                        guildTokenCost,
                        guildTokenCoinCost,
                        creditCosts,
                        incrementalCost,
                        cumulativeCost: cumulativeKnown ? cumulativeCost : null,
                        purchased: level <= currentLevel,
                    };
                });
            return {
                guildBuffHrid,
                shrineTypeHrid,
                shrineTypeName: `${prettifyHrid(shrineTypeHrid)} Shrine`,
                name: detail.name || detail.displayName || prettifyHrid(guildBuffHrid),
                isCombat: Boolean(detail.isCombat) || /_combat$/.test(guildBuffHrid),
                currentLevel,
                levels,
            };
        }).filter((shrine) => shrine.levels.length)
            .sort((left, right) => Number(right.isCombat) - Number(left.isCombat) || left.name.localeCompare(right.name));
        const groupMap = new Map();
        shrines.forEach((shrine) => {
            if (!groupMap.has(shrine.shrineTypeHrid)) {
                groupMap.set(shrine.shrineTypeHrid, {
                    shrineTypeHrid: shrine.shrineTypeHrid,
                    name: shrine.shrineTypeName,
                    buffs: [],
                });
            }
            groupMap.get(shrine.shrineTypeHrid).buffs.push(shrine);
        });
        const shrineGroups = [...groupMap.values()]
            .map((group) => ({
                ...group,
                levelCount: group.buffs.reduce((sum, buff) => sum + buff.levels.length, 0),
                pricedLevelCount: group.buffs.flatMap((buff) => buff.levels).filter((level) => Number.isFinite(level.incrementalCost)).length,
            }))
            .sort(compareGuildShrines);

        return {
            credits,
            iconTarget,
            creditValues,
            guildTokenRoutes: valuedTokenRoutes,
            guildTokenValue,
            shrines,
            shrineGroups,
            pricedLevelCount: shrines.flatMap((shrine) => shrine.levels).filter((level) => Number.isFinite(level.incrementalCost)).length,
            levelCount: shrines.reduce((sum, shrine) => sum + shrine.levels.length, 0),
        };
    }

    function getTrialName(trialHrid, trialDetails = {}, skillDetails = {}) {
        const detail = trialDetails[trialHrid] || {};
        const skillHrid = detail.skillHrid || "";
        if (skillHrid) return getSkillName(skillHrid, skillDetails);
        return detail.name || prettifyHrid(trialHrid).replace(/^Guild Combat\s+/i, "").replace(/^Trial\s+/i, "");
    }

    function getProfileSkillLevel(member, skillHrid) {
        if (!member || !member.profile || !skillHrid) return null;
        const skill = member.profile.skills.find((entry) => entry.skillHrid === skillHrid);
        return skill ? skill.level : null;
    }

    function getAuraDefinition(auraHrid) {
        return AURA_DEFINITIONS.find((aura) => aura.hrid === auraHrid) || null;
    }

    function getSpecialAbilityDefinition(abilityHrid) {
        return SPECIAL_ABILITY_DEFINITIONS.find((ability) => ability.hrid === abilityHrid) || null;
    }

    function getAuraAssignment(auraAssignments, memberId) {
        const assignment = asObject(auraAssignments)[String(memberId)];
        if (typeof assignment === "string") return assignment;
        return assignment && typeof assignment.auraHrid === "string" ? assignment.auraHrid : "";
    }

    function getEffectiveAuraAssignment(auraAssignments, member) {
        if (!member) return "";
        if (Object.prototype.hasOwnProperty.call(asObject(auraAssignments), String(member.id))) {
            return getAuraAssignment(auraAssignments, member.id);
        }
        const combatLevel = getProfileSkillLevel(member, "/skills/combat");
        if (!Number.isFinite(combatLevel)) return "";
        return combatLevel >= 110 ? "/abilities/insanity" : "/abilities/revive";
    }

    function getTrialCapacity(kind, buildingLevels = {}) {
        if (buildingLevels === null) return null;
        const isCombat = kind === "combat";
        const base = isCombat ? 40 : 20;
        const hrid = isCombat ? "/guild_buildings/combat_encampment" : "/guild_buildings/skilling_encampment";
        const level = Math.max(0, Math.floor(Number(asObject(buildingLevels)[hrid]) || 0));
        return base + level * (isCombat ? 4 : 2);
    }

    function analyzeGuildStructures(guild, buildingLevels, buildingDetails = {}, shrineDetails = {}) {
        const points = Number(guild && guild.guildPoints);
        const availablePoints = guild && guild.guildPoints !== null && guild.guildPoints !== undefined && Number.isFinite(points) ? Math.floor(points) : null;
        const levels = asObject(buildingLevels);
        const makeRows = (details, kind, prefix) => [...new Set([...Object.keys(asObject(details)), ...Object.keys(levels).filter((hrid) => hrid.startsWith(prefix))])]
            .map((hrid) => {
                const detail = asObject(asObject(details)[hrid]);
                const rawLevel = Number(levels[hrid]);
                const currentLevel = buildingLevels === null ? null : Number.isFinite(rawLevel) ? Math.max(0, Math.floor(rawLevel)) : 0;
                const costs = detail.guildPointCosts && typeof detail.guildPointCosts === "object" ? detail.guildPointCosts : {};
                const levelCosts = Object.entries(costs).filter(([, value]) => value !== null && value !== undefined && value !== "")
                    .map(([key, value]) => ({ level: Number(key), cost: Number(value) }))
                    .filter((entry) => Number.isSafeInteger(entry.level) && entry.level > 0 && Number.isFinite(entry.cost) && entry.cost >= 0)
                    .sort((left, right) => left.level - right.level);
                const listedMax = levelCosts.length ? levelCosts[levelCosts.length - 1].level : 0;
                const configuredMax = Number(detail.maxLevel);
                const maxLevel = Number.isSafeInteger(configuredMax) && configuredMax > 0 ? configuredMax : listedMax || null;
                const maxed = currentLevel !== null && maxLevel !== null && currentLevel >= maxLevel;
                const nextLevel = currentLevel === null || maxed ? null : currentLevel + 1;
                const nextCost = nextLevel === null ? null : levelCosts.find((entry) => entry.level === nextLevel)?.cost ?? null;
                const futureCosts = currentLevel === null || maxLevel === null ? [] : Array.from({ length: Math.max(0, maxLevel - currentLevel) }, (_, index) => levelCosts.find((entry) => entry.level === currentLevel + index + 1)?.cost);
                return {
                    hrid,
                    kind,
                    name: detail.name || detail.displayName || (kind === "shrine" ? `Shrine of ${prettifyHrid(hrid)}` : prettifyHrid(hrid)),
                    sortIndex: Number(detail.sortIndex) || 0,
                    currentLevel,
                    maxLevel,
                    nextLevel,
                    nextCost,
                    shortfall: nextCost === null || availablePoints === null ? null : Math.max(0, nextCost - availablePoints),
                    remainingCost: maxed ? 0 : futureCosts.length && futureCosts.every(Number.isFinite) ? futureCosts.reduce((sum, cost) => sum + cost, 0) : null,
                    levelCosts,
                    maxed,
                };
            }).sort((left, right) => left.sortIndex - right.sortIndex || left.name.localeCompare(right.name));
        return {
            availablePoints,
            lifetimePoints: guild && guild.lifetimeGuildPoints !== null && guild.lifetimeGuildPoints !== undefined && Number.isFinite(Number(guild.lifetimeGuildPoints)) ? Math.floor(Number(guild.lifetimeGuildPoints)) : null,
            buildings: makeRows(buildingDetails, "building", "/guild_buildings/").sort(compareGuildBuildings),
            shrines: makeRows(shrineDetails, "shrine", "/guild_shrines/").sort(compareGuildShrines),
        };
    }

    function recordGuildPointsHistory(history, guild, observedAt = Date.now()) {
        const previous = Array.isArray(history) ? history : [];
        if (!guild) return previous;
        const available = guild.guildPoints === null || guild.guildPoints === undefined ? null : Number(guild.guildPoints);
        const lifetime = guild.lifetimeGuildPoints === null || guild.lifetimeGuildPoints === undefined ? null : Number(guild.lifetimeGuildPoints);
        if (!Number.isFinite(available) && !Number.isFinite(lifetime)) return previous;
        const current = { available: Number.isFinite(available) ? Math.floor(available) : null, lifetime: Number.isFinite(lifetime) ? Math.floor(lifetime) : null, observedAt };
        const latest = previous[previous.length - 1];
        return latest && latest.available === current.available && latest.lifetime === current.lifetime ? previous : [...previous, current].slice(-60);
    }

    // Guild exp samples: { level, experience, observedAt }. The game's guild.updatedAt is used as the
    // sample time when present so reloads do not distort the rate. A new sample replaces the newest
    // one while that one is under 5 minutes after the sample before it, keeping samples ~5 minutes apart.
    const GUILD_EXP_SAMPLE_SPACING_MS = 5 * 60_000;
    const GUILD_EXP_HISTORY_LIMIT = 400;
    const GUILD_EXP_RATE_WINDOW_MS = DAY_MS;
    const GUILD_EXP_RATE_MIN_SPAN_MS = 15 * 60_000;
    const GUILD_LEVELS_PER_MEMBER_SLOT = 3;

    function recordGuildExperienceHistory(history, guild, observedAt = Date.now()) {
        const source = Array.isArray(history) ? history : [];
        const previous = source.filter((sample) => sample && Number.isFinite(sample.experience) && Number.isFinite(sample.observedAt));
        if (!guild) return source;
        const experience = Number(guild.experience);
        const level = Number(guild.level);
        if (guild.experience === null || guild.experience === undefined || !Number.isFinite(experience)) return source;
        const updatedAt = toTimestamp(guild.updatedAt);
        const current = { level: Number.isSafeInteger(level) ? level : null, experience, observedAt: updatedAt ?? observedAt };
        const latest = previous[previous.length - 1];
        if (latest && current.observedAt <= latest.observedAt) {
            if (latest.experience === current.experience) return source;
            if (current.observedAt < latest.observedAt) return source;
        }
        const beforeLatest = previous[previous.length - 2];
        const replaceLatest = latest && beforeLatest && latest.observedAt - beforeLatest.observedAt < GUILD_EXP_SAMPLE_SPACING_MS;
        const next = replaceLatest ? [...previous.slice(0, -1), current] : [...previous, current];
        const cutoff = current.observedAt - 7 * DAY_MS;
        return next.filter((sample) => sample.observedAt >= cutoff).slice(-GUILD_EXP_HISTORY_LIMIT);
    }

    function estimateGuildExperienceRate(history) {
        const samples = (Array.isArray(history) ? history : []).filter((sample) => sample && Number.isFinite(sample.experience) && Number.isFinite(sample.observedAt));
        const latest = samples[samples.length - 1];
        if (!latest) return null;
        const reference = samples.find((sample) => sample.observedAt >= latest.observedAt - GUILD_EXP_RATE_WINDOW_MS);
        const spanMs = latest.observedAt - reference.observedAt;
        if (spanMs < GUILD_EXP_RATE_MIN_SPAN_MS) return null;
        const gained = latest.experience - reference.experience;
        if (gained < 0) return null;
        return { perHour: gained / (spanMs / HOUR_MS), spanMs, fromAt: reference.observedAt, toAt: latest.observedAt };
    }

    function analyzeGuildLevel(guild, levelExperienceTable, rate = null) {
        const table = Array.isArray(levelExperienceTable) ? levelExperienceTable : [];
        const level = Number(guild && guild.level);
        const rawExperience = guild ? guild.experience : null;
        const experience = rawExperience === null || rawExperience === undefined ? NaN : Number(rawExperience);
        const known = Number.isSafeInteger(level) && level > 0;
        const expAt = (targetLevel) => {
            const value = Number(table[targetLevel]);
            return table[targetLevel] !== null && table[targetLevel] !== undefined && Number.isFinite(value) ? value : null;
        };
        const perHour = rate && Number.isFinite(rate.perHour) ? rate.perHour : null;
        const hoursFor = (needed) => needed === null ? null : needed === 0 ? 0 : perHour > 0 ? needed / perHour : null;
        const remainingTo = (targetLevel) => {
            const target = expAt(targetLevel);
            return target === null || !Number.isFinite(experience) ? null : Math.max(0, target - experience);
        };
        const nextLevel = known ? level + 1 : null;
        const nextSlotLevel = known ? Math.ceil((level + 1) / GUILD_LEVELS_PER_MEMBER_SLOT) * GUILD_LEVELS_PER_MEMBER_SLOT : null;
        const levelStart = known ? expAt(level) : null;
        const levelEnd = known ? expAt(nextLevel) : null;
        const progress = levelStart !== null && levelEnd !== null && levelEnd > levelStart && Number.isFinite(experience)
            ? Math.min(1, Math.max(0, (experience - levelStart) / (levelEnd - levelStart)))
            : null;
        const expToNextLevel = known ? remainingTo(nextLevel) : null;
        const expToNextSlot = known ? remainingTo(nextSlotLevel) : null;
        return {
            level: known ? level : null,
            experience: Number.isFinite(experience) ? experience : null,
            perHour,
            progress,
            nextLevel,
            expToNextLevel,
            hoursToNextLevel: hoursFor(expToNextLevel),
            nextSlotLevel,
            expToNextSlot,
            hoursToNextSlot: hoursFor(expToNextSlot),
        };
    }

    function recordLeaderboardObservation(observations, message, guild, roster = [], typeDetails = {}, observedAt = Date.now()) {
        const previous = asObject(observations);
        const leaderboard = asObject(message && message.leaderboard);
        const type = String(message && message.leaderboardType || "");
        const category = String(message && message.leaderboardCategory || "");
        if (!guild || !type || !category || !Array.isArray(leaderboard.rows)) return previous;
        const isGuild = type === "guild" || Boolean(asObject(typeDetails)[type]?.isGuild);
        const isSkill = Object.prototype.hasOwnProperty.call(SKILL_EMOJIS, `/skills/${category}`) && category !== "combat";
        if (!isGuild && !isSkill) return previous;
        const filter = [message.guildTypeFilter || "all", message.gameModeFilter || "all", message.trialFilter || "all"].map(String).join(":");
        const key = `${type}:${category}:${filter}`;
        const revision = Number(message.leaderboardRevision) || 0;
        if (Number(previous[key]?.revision) > revision) return previous;
        const rows = [...leaderboard.rows, message.personalRow].filter((row) => row && typeof row === "object");
        const rankOf = (row) => {
            const rank = Number(row.rank);
            return Number.isSafeInteger(rank) && rank > 0 ? rank : null;
        };
        const sameIdentity = (row, person) => (row.id !== null && row.id !== undefined && person.id !== null && person.id !== undefined && String(row.id) === String(person.id)) ||
            Boolean(row.name && person.name && normalizeName(row.name) === normalizeName(person.name));
        const matches = isGuild ? [] : roster.flatMap((member) => {
            const row = rows.find((entry) => sameIdentity(entry, member) && rankOf(entry) !== null && rankOf(entry) <= 100);
            return row ? [{ id: String(member.id), name: member.name, rank: rankOf(row) }] : [];
        });
        const guildRow = isGuild ? rows.find((row) => sameIdentity(row, guild) && rankOf(row) !== null) : null;
        const next = { ...previous, [key]: { type, category, filter, isGuild, guildRank: guildRow ? rankOf(guildRow) : null, members: matches, revision, observedAt } };
        return Object.fromEntries(Object.entries(next).sort((left, right) => left[1].observedAt - right[1].observedAt).slice(-100));
    }

    function getMemberLeaderboardSpots(observations, member) {
        if (!member) return [];
        return Object.values(asObject(observations)).flatMap((board) => {
            if (!board || board.isGuild) return [];
            const match = (Array.isArray(board.members) ? board.members : []).find((entry) => String(entry.id) === String(member.id) || normalizeName(entry.name) === normalizeName(member.name));
            return match ? [{ category: board.category, type: board.type, filter: board.filter, rank: match.rank, observedAt: board.observedAt }] : [];
        }).sort((left, right) => left.rank - right.rank || left.category.localeCompare(right.category));
    }

    function getGuildLeaderboardSpots(observations) {
        return Object.values(asObject(observations)).filter((board) => board && board.isGuild && Number.isSafeInteger(board.guildRank) && board.guildRank > 0)
            .sort((left, right) => left.category.localeCompare(right.category) || String(left.filter).localeCompare(String(right.filter)));
    }

    function strongestSkill(member, skillDetails = {}) {
        if (!member || !member.profile) return null;
        const skills = member.profile.skills
            .filter((skill) => skill.skillHrid !== TOTAL_LEVEL_HRID)
            .sort((left, right) => right.level - left.level || getSkillName(left.skillHrid, skillDetails).localeCompare(getSkillName(right.skillHrid, skillDetails)));
        if (!skills.length) return null;
        return { ...skills[0], name: getSkillName(skills[0].skillHrid, skillDetails) };
    }

    function analyzeTrials({
        aggregate,
        weeklyTrialSet = {},
        trialDetails = {},
        signupLevels = {},
        trialMinLevels = {},
        guildWeekStartAt = null,
        skillDetails = {},
        auraAssignments = {},
        buildingLevels = {},
        now = Date.now(),
    }) {
        const skillingHrids = Array.isArray(weeklyTrialSet.skillHrids) ? weeklyTrialSet.skillHrids : [];
        const combatHrids = Array.isArray(weeklyTrialSet.combatHrids) ? weeklyTrialSet.combatHrids : [];
        const minimums = parseJsonObject(trialMinLevels);
        const currentMembers = aggregate.members.map((member) => {
            const active = isCurrentSignup(member, guildWeekStartAt, now);
            return {
                ...member,
                desiredAuraHrid: getEffectiveAuraAssignment(auraAssignments, member),
                currentSkillingTrialHrid: active ? member.signedUpSkillingTrialHrid : "",
                currentCombatTrialHrid: active ? member.signedUpCombatTrialHrid : "",
                currentCombatRoleHrid: active ? member.signedUpCombatRoleHrid : "",
            };
        });

        const memberById = new Map(currentMembers.map((member) => [String(member.id), member]));
        const makeTrial = (trialHrid, kind) => {
            const detail = trialDetails[trialHrid] || {};
            const signups = currentMembers
                .filter((member) => (kind === "combat" ? member.currentCombatTrialHrid : member.currentSkillingTrialHrid) === trialHrid)
                .map((member) => {
                    const levels = signupLevels[member.id] || {};
                    const signupLevel = Number(kind === "combat" ? levels.combatLevel : levels.skillingTrialLevel);
                    const profileLevel = kind === "skilling" ? getProfileSkillLevel(member, detail.skillHrid) : null;
                    return {
                        memberId: member.id,
                        memberName: member.name,
                        level: Number.isFinite(signupLevel) && signupLevel > 0 ? signupLevel : profileLevel,
                        roleHrid: kind === "combat" ? member.currentCombatRoleHrid : "",
                    };
                })
                .sort((left, right) => (right.level || 0) - (left.level || 0) || left.memberName.localeCompare(right.memberName));
            const knownLevels = signups.map((entry) => entry.level).filter(Number.isFinite);
            const roles = signups.reduce((result, entry) => {
                const role = entry.roleHrid || "unselected";
                result[role] = (result[role] || 0) + 1;
                return result;
            }, {});
            const assignedMembersFor = (abilityHrid) => signups.filter((entry) => memberById.get(String(entry.memberId))?.desiredAuraHrid === abilityHrid);
            const auraCoverage = kind === "combat" ? AURA_DEFINITIONS.map((aura) => {
                const assignedMembers = assignedMembersFor(aura.hrid);
                return {
                    ...aura,
                    members: assignedMembers,
                    count: assignedMembers.length,
                    status: assignedMembers.length === 0 ? "missing" : assignedMembers.length === 1 ? "covered" : "duplicate",
                };
            }) : [];
            const utilityAssignments = kind === "combat" ? UTILITY_DEFINITIONS.map((ability) => {
                const members = assignedMembersFor(ability.hrid);
                return { ...ability, members, count: members.length };
            }) : [];

            return {
                trialHrid,
                kind,
                name: getTrialName(trialHrid, trialDetails, skillDetails),
                skillHrid: detail.skillHrid || "",
                // trialMinLevelsData is the level the game reports for each trial (its start/progress level),
                // not a member signup requirement, so it never restricts who can join.
                reportedLevel: Number(minimums[trialHrid]) || null,
                capacity: getTrialCapacity(kind, buildingLevels),
                signups,
                signupCount: signups.length,
                averageLevel: knownLevels.length ? knownLevels.reduce((sum, level) => sum + level, 0) / knownLevels.length : null,
                minSignupLevel: knownLevels.length ? Math.min(...knownLevels) : null,
                maxSignupLevel: knownLevels.length ? Math.max(...knownLevels) : null,
                roles,
                auraCoverage,
                utilityAssignments,
                auraCoveredCount: auraCoverage.filter((aura) => aura.status === "covered").length,
                auraIssueCount: auraCoverage.filter((aura) => aura.status !== "covered").length,
            };
        };

        const skilling = skillingHrids.map((hrid) => makeTrial(hrid, "skilling"));
        const combat = combatHrids.map((hrid) => makeTrial(hrid, "combat"));
        const eligibleMembers = currentMembers.filter((member) => skilling.some((trial) => {
            const level = getProfileSkillLevel(member, trial.skillHrid);
            return Number.isFinite(level);
        }));
        // Members the plan cannot place (no captured levels) still hold their current slots.
        const eligibleIds = new Set(eligibleMembers.map((member) => String(member.id)));
        const planCapacities = new Map(skilling.map((trial) => [
            trial.trialHrid,
            Number.isFinite(trial.capacity) ? Math.max(0, trial.capacity - trial.signups.filter((entry) => !eligibleIds.has(String(entry.memberId))).length) : null,
        ]));
        const recommendations = buildSkillingRecommendations(eligibleMembers, skilling, aggregate.skills, trialDetails, skillDetails, planCapacities);
        const medianSuggestions = buildMedianTrialSuggestions(currentMembers, skilling, aggregate.skills);
        const recommendationById = new Map(recommendations.map((entry) => [String(entry.memberId), entry]));
        const memberComparisons = currentMembers.map((member) => {
            const recommendation = recommendationById.get(String(member.id));
            if (recommendation) return recommendation;
            const currentTrial = skilling.find((trial) => trial.trialHrid === member.currentSkillingTrialHrid);
            return {
                memberId: member.id,
                memberName: member.name,
                currentTrialHrid: member.currentSkillingTrialHrid,
                currentTrialName: currentTrial ? currentTrial.name : member.currentSkillingTrialHrid
                    ? getTrialName(member.currentSkillingTrialHrid, trialDetails, skillDetails) : "No skilling signup",
                recommendedTrialHrid: "",
                recommendedTrialName: "Unknown",
                recommendedLevel: null,
                signupStatus: member.profile && member.profile.skills.length ? "ineligible" : "missingProfile",
                reason: member.profile && member.profile.skills.length ? "No captured level for a current trial skill" : "Profile skill levels not captured",
            };
        }).sort((left, right) => left.memberName.localeCompare(right.memberName));
        const optimalDistribution = skilling.map((trial) => {
            const assignments = recommendations.filter((entry) => entry.recommendedTrialHrid === trial.trialHrid)
                .sort((left, right) => left.memberName.localeCompare(right.memberName));
            const actualProfileLevels = trial.signups.map((entry) => getProfileSkillLevel(memberById.get(String(entry.memberId)), trial.skillHrid)).filter(Number.isFinite);
            const targetTotalLevel = assignments.reduce((sum, entry) => sum + entry.recommendedLevel, 0);
            const actualTotalLevel = actualProfileLevels.reduce((sum, level) => sum + level, 0);
            const unknownActualCount = trial.signups.filter((entry) => !recommendationById.has(String(entry.memberId))).length;
            return {
                trialHrid: trial.trialHrid,
                trialName: trial.name,
                assignments,
                actualSignups: trial.signups,
                actualProfileCount: actualProfileLevels.length,
                actualAverageLevel: actualProfileLevels.length ? actualProfileLevels.reduce((sum, level) => sum + level, 0) / actualProfileLevels.length : null,
                targetProfileCount: assignments.length,
                targetAverageLevel: assignments.length ? targetTotalLevel / assignments.length : null,
                targetTotalLevel,
                actualTotalLevel,
                capacity: trial.capacity,
                planCapacity: planCapacities.get(trial.trialHrid),
                unknownActualCount,
                aligned: assignments.filter((entry) => entry.signupStatus === "aligned"),
                signedElsewhere: assignments.filter((entry) => entry.currentTrialHrid !== trial.trialHrid),
            };
        });
        const plannedTotalLevel = optimalDistribution.reduce((sum, trial) => sum + trial.targetTotalLevel, 0);
        const currentTotalLevel = optimalDistribution.reduce((sum, trial) => sum + trial.actualTotalLevel, 0);
        const auraTracking = currentMembers
            .filter((member) => member.desiredAuraHrid)
            .map((member) => {
                const ability = getSpecialAbilityDefinition(member.desiredAuraHrid);
                const trial = combat.find((entry) => entry.trialHrid === member.currentCombatTrialHrid) || null;
                const coverage = trial && ability?.kind === "aura" ? trial.auraCoverage.find((entry) => entry.hrid === member.desiredAuraHrid) : null;
                return {
                    memberId: member.id,
                    memberName: member.name,
                    auraHrid: member.desiredAuraHrid,
                    auraName: ability ? ability.name : prettifyHrid(member.desiredAuraHrid),
                    kind: ability?.kind || "unknown",
                    scalingSkillHrid: ability?.scalingSkillHrid || "",
                    scalingLevel: ability?.scalingSkillHrid ? getProfileSkillLevel(member, ability.scalingSkillHrid) : null,
                    combatTrialHrid: member.currentCombatTrialHrid,
                    combatTrialName: trial ? trial.name : "Not signed up",
                    status: !trial ? "unsigned" : !ability ? "unknown" : ability.kind === "utility" ? "assigned" : coverage?.status || "missing",
                };
            })
            .sort((left, right) => left.auraName.localeCompare(right.auraName) || left.memberName.localeCompare(right.memberName));

        return {
            hasTrialData: skilling.length > 0 || combat.length > 0,
            skilling,
            combat,
            recommendations,
            memberComparisons,
            missingRecommendedSignup: recommendations.filter((entry) => entry.signupStatus === "combatOnly" || entry.signupStatus === "unsigned"),
            wrongRecommendedSignup: recommendations.filter((entry) => entry.signupStatus === "different"),
            medianSuggestions,
            optimalDistribution,
            plannedTotalLevel,
            currentTotalLevel,
            noSlotRecommendations: recommendations.filter((entry) => entry.signupStatus === "noSlot"),
            auraTracking,
            skillingSignedCount: currentMembers.filter((member) => member.currentSkillingTrialHrid).length,
            combatSignedCount: currentMembers.filter((member) => member.currentCombatTrialHrid).length,
            anyTrialSignedCount: currentMembers.filter((member) => member.currentSkillingTrialHrid || member.currentCombatTrialHrid).length,
            unsignedTrials: currentMembers.filter((member) => !member.currentSkillingTrialHrid && !member.currentCombatTrialHrid),
        };
    }

    // Optimal skilling roster: each member joins at most one of this week's skilling trials, each trial
    // holds at most its open slots, and the plan maximizes the total captured level summed over all
    // trials. This is an assignment problem, solved exactly with the Hungarian algorithm. On exact ties
    // a member's current signup is kept so nobody is asked to move for no gain.
    const PLAN_KEEP_CURRENT_BONUS = 1e-6;

    function buildSkillingRecommendations(members, trials, aggregateSkills = [], trialDetails = {}, skillDetails = {}, capacities = null) {
        if (!trials.length) return [];
        const medianBySkill = new Map(aggregateSkills.map((skill) => [skill.skillHrid, skill.median]));
        const candidates = members
            .map((member) => {
                const options = trials
                    .map((trial) => {
                        const level = getProfileSkillLevel(member, trial.skillHrid);
                        const guildMedian = medianBySkill.get(trial.skillHrid);
                        return { trial, level, guildMedian, medianDifference: Number.isFinite(guildMedian) ? level - guildMedian : level };
                    })
                    .filter((option) => Number.isFinite(option.level));
                return { member, options };
            })
            .filter((candidate) => candidate.options.length)
            .sort((left, right) => left.member.name.localeCompare(right.member.name) || String(left.member.id).localeCompare(String(right.member.id)));
        if (!candidates.length) return [];

        const capacityFor = (trial) => {
            const value = capacities ? capacities.get(trial.trialHrid) : null;
            return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : candidates.length;
        };
        const slots = trials.flatMap((trial) => Array(Math.min(capacityFor(trial), candidates.length)).fill(trial.trialHrid));
        // One "no slot" column per member keeps the problem solvable when slots run out.
        const columnCount = slots.length + candidates.length;
        const unavailable = 1e9;
        const optionMaps = candidates.map((candidate) => new Map(candidate.options.map((option) => [option.trial.trialHrid, option])));
        const costs = candidates.map((candidate, row) => Array.from({ length: columnCount }, (_, column) => {
            if (column >= slots.length) return 0;
            const option = optionMaps[row].get(slots[column]);
            if (!option) return unavailable;
            const keep = candidate.member.currentSkillingTrialHrid === slots[column] ? PLAN_KEEP_CURRENT_BONUS : 0;
            return -(option.level + keep);
        }));
        const columnForRow = solveAssignment(costs);

        const assignments = candidates.map((candidate, row) => {
            const column = columnForRow[row];
            const option = column < slots.length && costs[row][column] !== unavailable ? optionMaps[row].get(slots[column]) : null;
            const currentHrid = candidate.member.currentSkillingTrialHrid;
            const currentTrial = trials.find((trial) => trial.trialHrid === currentHrid) || null;
            const currentLevel = currentTrial ? getProfileSkillLevel(candidate.member, currentTrial.skillHrid) : null;
            const best = [...candidate.options].sort((left, right) => right.level - left.level)[0];
            const isAligned = Boolean(option) && currentHrid === option.trial.trialHrid;
            const signupStatus = !option ? "noSlot"
                : isAligned ? "aligned"
                : currentHrid ? "different"
                : candidate.member.currentCombatTrialHrid ? "combatOnly" : "unsigned";
            let reason = "Highest total level for the guild";
            if (!option) reason = "Every open slot in this week's skilling trials goes to a higher level";
            else if (!currentHrid) reason = `No skilling signup; best spot is ${option.trial.name}`;
            else if (!isAligned) reason = `Signed for ${currentTrial ? currentTrial.name : getTrialName(currentHrid, trialDetails, skillDetails)}; best spot is ${option.trial.name}`;
            return {
                memberId: candidate.member.id,
                memberName: candidate.member.name,
                currentTrialHrid: currentHrid,
                currentTrialName: currentTrial ? currentTrial.name : currentHrid
                    ? getTrialName(currentHrid, trialDetails, skillDetails) : "No skilling signup",
                currentLevel,
                recommendedTrialHrid: option ? option.trial.trialHrid : "",
                recommendedTrialName: option ? option.trial.name : "No open slot",
                recommendedLevel: option ? option.level : null,
                recommendedGuildMedian: option ? option.guildMedian : null,
                medianDifference: option ? option.medianDifference : null,
                bestTrialName: best.trial.name,
                bestLevel: best.level,
                isAligned,
                signupStatus,
                reason,
            };
        });

        return assignments.sort((left, right) => {
            if (left.isAligned !== right.isAligned) return left.isAligned ? 1 : -1;
            return left.memberName.localeCompare(right.memberName);
        });
    }

    // Hungarian algorithm (shortest augmenting path with potentials) for a rows x columns cost matrix
    // with rows <= columns. Returns the column chosen for each row, minimizing the total cost.
    function solveAssignment(costs) {
        const rows = costs.length;
        if (!rows) return [];
        const columns = costs[0].length;
        if (columns < rows) throw new Error("solveAssignment needs at least as many columns as rows");
        const rowPotentials = new Float64Array(rows + 1);
        const columnPotentials = new Float64Array(columns + 1);
        const matchedRows = new Int32Array(columns + 1);
        const previousColumns = new Int32Array(columns + 1);
        for (let row = 1; row <= rows; row += 1) {
            matchedRows[0] = row;
            const minimumCosts = new Float64Array(columns + 1).fill(Infinity);
            const used = new Uint8Array(columns + 1);
            let column = 0;
            do {
                used[column] = 1;
                const activeRow = matchedRows[column];
                let adjustment = Infinity;
                let nextColumn = 0;
                for (let candidateColumn = 1; candidateColumn <= columns; candidateColumn += 1) {
                    if (used[candidateColumn]) continue;
                    const reducedCost = costs[activeRow - 1][candidateColumn - 1] - rowPotentials[activeRow] - columnPotentials[candidateColumn];
                    if (reducedCost < minimumCosts[candidateColumn]) {
                        minimumCosts[candidateColumn] = reducedCost;
                        previousColumns[candidateColumn] = column;
                    }
                    if (minimumCosts[candidateColumn] < adjustment) {
                        adjustment = minimumCosts[candidateColumn];
                        nextColumn = candidateColumn;
                    }
                }
                for (let candidateColumn = 0; candidateColumn <= columns; candidateColumn += 1) {
                    if (used[candidateColumn]) {
                        rowPotentials[matchedRows[candidateColumn]] += adjustment;
                        columnPotentials[candidateColumn] -= adjustment;
                    } else {
                        minimumCosts[candidateColumn] -= adjustment;
                    }
                }
                column = nextColumn;
            } while (matchedRows[column]);
            do {
                const previous = previousColumns[column];
                matchedRows[column] = matchedRows[previous];
                column = previous;
            } while (column);
        }
        const columnForRow = new Array(rows);
        for (let column = 1; column <= columns; column += 1) {
            if (matchedRows[column]) columnForRow[matchedRows[column] - 1] = column - 1;
        }
        return columnForRow;
    }

    function buildMedianTrialSuggestions(members, trials, aggregateSkills) {
        if (!trials.length) return [];
        const medianBySkill = new Map((Array.isArray(aggregateSkills) ? aggregateSkills : []).map((skill) => [skill.skillHrid, skill.median]));
        return members.map((member) => {
            const options = trials.map((trial) => {
                const level = getProfileSkillLevel(member, trial.skillHrid);
                const guildMedian = medianBySkill.get(trial.skillHrid);
                return {
                    trialHrid: trial.trialHrid,
                    trialName: trial.name,
                    skillHrid: trial.skillHrid,
                    level,
                    guildMedian,
                    medianDifference: Number.isFinite(level) && Number.isFinite(guildMedian) ? level - guildMedian : null,
                };
            }).filter((option) => Number.isFinite(option.level) && Number.isFinite(option.guildMedian))
                .sort((left, right) => right.medianDifference - left.medianDifference || right.level - left.level || left.trialName.localeCompare(right.trialName));
            if (!options.length) return null;
            return {
                memberId: member.id,
                memberName: member.name,
                currentTrialHrid: member.currentSkillingTrialHrid,
                first: options[0],
                second: options[1] || null,
            };
        }).filter(Boolean).sort((left, right) => left.memberName.localeCompare(right.memberName));
    }

    function makeSnapshot(guild, aggregate, capturedAt = Date.now(), trialAnalysis = null) {
        const snapshot = {
            capturedAt,
            guildId: guild && guild.id !== undefined ? String(guild.id) : "",
            guildName: guild && guild.name ? guild.name : "Unknown guild",
            memberCount: aggregate.memberCount,
            coveredCount: aggregate.coveredCount,
            skills: aggregate.skills.reduce((result, skill) => {
                result[skill.skillHrid] = {
                    average: Number(skill.average.toFixed(4)),
                    median: skill.median,
                    minLevel: skill.minLevel,
                    maxLevel: skill.maxLevel,
                    maxMembers: skill.maxMembers,
                    above100: skill.thresholdCounts[100].count,
                    above125: skill.thresholdCounts[125].count,
                    above150: skill.thresholdCounts[150].count,
                    sampleSize: skill.sampleSize,
                };
                if (skill.skillHrid === TOTAL_LEVEL_HRID) {
                    TOTAL_LEVEL_THRESHOLDS.forEach((threshold) => {
                        result[skill.skillHrid][`above${threshold}`] = skill.thresholdCounts[threshold].count;
                    });
                }
                return result;
            }, {}),
        };
        if (trialAnalysis) {
            snapshot.trials = {
                skillingSignedCount: trialAnalysis.skillingSignedCount,
                combatSignedCount: trialAnalysis.combatSignedCount,
                skilling: Object.fromEntries(trialAnalysis.skilling.map((trial) => [trial.trialHrid, trial.signupCount])),
                combat: Object.fromEntries(trialAnalysis.combat.map((trial) => [trial.trialHrid, trial.signupCount])),
                combatAuraCoverage: Object.fromEntries(trialAnalysis.combat.map((trial) => [
                    trial.trialHrid,
                    Object.fromEntries(trial.auraCoverage.map((aura) => [aura.hrid, aura.count])),
                ])),
                combatUtilityAssignments: Object.fromEntries(trialAnalysis.combat.map((trial) => [
                    trial.trialHrid,
                    Object.fromEntries(trial.utilityAssignments.map((ability) => [ability.hrid, ability.count])),
                ])),
            };
        }
        return snapshot;
    }

    function getPreviousSnapshot(snapshots, currentCapturedAt = Date.now()) {
        return [...(Array.isArray(snapshots) ? snapshots : [])]
            .filter((snapshot) => snapshot && snapshot.capturedAt < currentCapturedAt)
            .sort((left, right) => right.capturedAt - left.capturedAt)[0] || null;
    }

    function toCsv(aggregate, skillDetails = {}, trialDetails = {}, auraAssignments = {}, memberTracking = [], guildWeekStartAt = null) {
        const skillHrids = aggregate.skills.map((skill) => skill.skillHrid);
        const trackingById = new Map((Array.isArray(memberTracking) ? memberTracking : []).map((entry) => [String(entry.memberId), entry]));
        const header = ["Member", "Role", "Guild XP", "Weekly Guild XP", "Desired Special", "Offline Days", "Offline 3+ Days", "Previous Week Trial", `Missed Of Last ${RECENT_TRIAL_WEEKS} Trials`, "Skilling Trial", "Combat Trial", "Combat Role", "Captured At", ...skillHrids.map((hrid) => getSkillName(hrid, skillDetails))];
        const rows = aggregate.members.map((member) => {
            const profile = member.profile;
            const tracking = trackingById.get(String(member.id));
            const skillMap = new Map((profile ? profile.skills : []).map((skill) => [skill.skillHrid, skill.level]));
            const currentSignup = isCurrentSignup(member, guildWeekStartAt);
            const previousWeekLabel = tracking && tracking.previousWeekStatus === "participated" ? "Signed"
                : tracking && tracking.previousWeekStatus === "missed" ? "No signup" : "Unknown";
            return [
                member.name,
                prettifyHrid(member.role),
                member.experience,
                member.weeklyExperience,
                (getSpecialAbilityDefinition(getEffectiveAuraAssignment(auraAssignments, member)) || {}).name || "",
                tracking && tracking.offlineDurationMs !== null ? (tracking.offlineDurationMs / DAY_MS).toFixed(1) : "",
                tracking && tracking.offlineThreeDays ? "Yes" : "No",
                previousWeekLabel,
                tracking && tracking.recentTrials ? `${tracking.recentTrials.missed} of ${tracking.recentTrials.known} known` : "",
                currentSignup && member.signedUpSkillingTrialHrid ? getTrialName(member.signedUpSkillingTrialHrid, trialDetails, skillDetails) : "",
                currentSignup && member.signedUpCombatTrialHrid ? getTrialName(member.signedUpCombatTrialHrid, trialDetails, skillDetails) : "",
                currentSignup && member.signedUpCombatRoleHrid ? prettifyHrid(member.signedUpCombatRoleHrid) : "",
                profile ? new Date(profile.capturedAt).toISOString() : "",
                ...skillHrids.map((hrid) => (skillMap.has(hrid) ? skillMap.get(hrid) : "")),
            ];
        });

        return [header, ...rows]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n");
    }

    function csvCell(value) {
        const text = String(value === null || value === undefined ? "" : value);
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    // ---- Recruitment chat message ----
    // `[g@]` is the game's chat token that links your own guild.
    const GUILD_CHAT_LINK = "[g@]";
    const RECRUIT_MESSAGE = `${GUILD_CHAT_LINK} We're looking for YOU to join! We're a top 30 guild in Guild Points with relaxed requirements, and no one gets kicked as long as you're online and signing up for trials. Hope you apply! :)`;

    function buildRecruitMessage() {
        return RECRUIT_MESSAGE;
    }

    const TRIAL_REMINDER_MESSAGE = "Hi! Friendly reminder to sign up for this week's guild trials (skilling or combat) when you get a chance. Thank you!";

    // After a whisper is sent, the game leaves "/w Name " in the chat box for a quick follow-up.
    // That leftover prefix (no message after the name) is safe to replace; anything else is a real draft.
    function isReplaceableChatDraft(draft) {
        const text = typeof draft === "string" ? draft : "";
        return text === "" || /^\/(?:w|whisper)[ \t]+\S+[ \t]*$/i.test(text);
    }

    function buildTrialReminderWhisper(name) {
        const trimmed = typeof name === "string" ? name.trim() : "";
        if (!trimmed || /\s/.test(trimmed)) return null;
        return `/w ${trimmed} ${TRIAL_REMINDER_MESSAGE}`;
    }

    return {
        GUILD_CHAT_LINK,
        buildRecruitMessage,
        TRIAL_REMINDER_MESSAGE,
        buildTrialReminderWhisper,
        solveAssignment,
        isReplaceableChatDraft,
        AURA_DEFINITIONS,
        UTILITY_DEFINITIONS,
        DAY_MS,
        SKILL_THRESHOLDS,
        TOTAL_LEVEL_HRID,
        TOTAL_LEVEL_THRESHOLDS,
        aggregateGuild,
        analyzeGuildEconomy,
        analyzeGuildStructures,
        analyzeTrials,
        asObject,
        buildMemberTracking,
        getRecentTrialRecord,
        RECENT_TRIAL_WEEKS,
        RECENT_TRIAL_MISS_LIMIT,
        compareSkillsByDisplayOrder,
        getPreviousSnapshot,
        getPreviousWeekTrialStatus,
        getTrialResultPoints,
        getWeeklyTrialPointsTotal,
        getProfileIdentity,
        getProfileSkillLevel,
        getAuraAssignment,
        getEffectiveAuraAssignment,
        getAuraDefinition,
        getGuildLeaderboardSpots,
        getMemberLeaderboardSpots,
        getSpecialAbilityDefinition,
        getItemName,
        getMarketQuote,
        getOfflineDurationMs,
        getTrialCapacity,
        isCurrentSignup,
        getSkillName,
        getSkillEmoji,
        getTrialName,
        makeSnapshot,
        median,
        normalizeName,
        normalizeProfile,
        normalizeRoster,
        normalizeSkills,
        parseJsonObject,
        prettifyHrid,
        recordWeeklyTrialParticipation,
        recordWeeklyTrialResults,
        recordGuildPointsHistory,
        recordGuildExperienceHistory,
        estimateGuildExperienceRate,
        analyzeGuildLevel,
        GUILD_LEVELS_PER_MEMBER_SLOT,
        recordLeaderboardObservation,
        resolveGuildWeekStart,
        resolveTrialSchedule,
        extractGuildBuffLevels,
        extractEconomyDefinitions,
        strongestSkill,
        toTimestamp,
        toCsv,
    };
});

function startGuildMonitor(Core) {
    "use strict";

    const SCRIPT_ID = "mwi-guild-monitor";
    const SCRIPT_VERSION = "0.17.1";
    const STORAGE_KEY = `${SCRIPT_ID}:v1`;
    const MARKET_STORAGE_KEY = `${SCRIPT_ID}:market:v1`;
    const MARKET_REFRESH_MS = 65 * 60_000;

    const pageWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const state = {
        guild: null,
        guildCharacterMap: {},
        guildSharableCharacterMap: {},
        guildTrialSignupLevelMap: {},
        guildWeeklyTrialSet: { skillHrids: [], combatHrids: [] },
        guildTrialDetails: {},
        guildBuildingLevels: null,
        guildBuildingDetails: {},
        guildShrineDetails: {},
        leaderboardTypeDetails: {},
        levelExperienceTable: [],
        skillDetails: {},
        itemDetails: {},
        guildBuffDetails: {},
        guildBuffLevels: {},
        marketData: {},
        marketItemValues: {},
        marketTimestamp: null,
        marketFetchedAt: null,
        marketLoading: false,
        marketError: "",
        ownCharacter: null,
        guildStore: null,
        isOpen: false,
        activeTab: "skills",
        query: "",
        sort: "game",
        profileDraftNotice: "",
        lastMessageAt: null,
        renderQueued: false,
        trialRevision: 0,
        trialAnalysisCache: null,
        guildTrialScheduleHourOffset: null,
        recruitNotice: null,
        expandedResultWeeks: new Set(),
        seenLatestResultWeeks: new Set(),
        expandedShrines: new Set(),
        expandedBuildingCosts: new Set(),
    };

    function defaultStore() {
        return { version: 1, guilds: {} };
    }

    function readStore() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
            return parsed && parsed.version === 1 && parsed.guilds ? parsed : defaultStore();
        } catch (_error) {
            return defaultStore();
        }
    }

    function writeStore(store) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
        } catch (error) {
            console.warn("[MWI Guild Monitor] Could not save local data.", error);
        }
    }

    function getMarketDataUrl() {
        const hostname = String(pageWindow.location && pageWindow.location.hostname || "");
        if (hostname.startsWith("test.")) return "https://test.milkywayidle.com/game_data/marketplace.json";
        if (hostname.endsWith("milkywayidlecn.com")) return "https://milkywayidlecn.com/game_data/marketplace.json";
        return "https://www.milkywayidle.com/game_data/marketplace.json";
    }

    function applyMarketData(payload, fetchedAt = Date.now()) {
        if (!payload || !payload.marketData || typeof payload.marketData !== "object") return false;
        state.marketData = payload;
        state.marketFetchedAt = fetchedAt;
        state.marketTimestamp = Core.toTimestamp(payload.timestamp) || fetchedAt;
        state.marketError = "";
        return true;
    }

    function readMarketCache() {
        try {
            const cached = JSON.parse(localStorage.getItem(MARKET_STORAGE_KEY) || "null");
            if (cached && cached.version === 1 && applyMarketData(cached.payload, Number(cached.fetchedAt) || 0)) return cached;
        } catch (_error) {
            // A broken or old cache is replaced by the next official market response.
        }
        return null;
    }

    function writeMarketCache(payload, fetchedAt) {
        try {
            localStorage.setItem(MARKET_STORAGE_KEY, JSON.stringify({ version: 1, fetchedAt, payload }));
        } catch (error) {
            console.warn("[MWI Guild Monitor] Could not cache market data.", error);
        }
    }

    function applyEconomyDefinitions(payload, onlyMissing = false) {
        const definitions = Core.extractEconomyDefinitions(payload);
        if (Object.keys(definitions.itemDetails).length && (!onlyMissing || !Object.keys(state.itemDetails).length)) {
            state.itemDetails = definitions.itemDetails;
        }
        if (Object.keys(definitions.guildBuffDetails).length && (!onlyMissing || !Object.keys(state.guildBuffDetails).length)) {
            state.guildBuffDetails = definitions.guildBuffDetails;
        }
        for (const [key, value] of [
            ["guildBuildingDetails", definitions.guildBuildingDetails],
            ["guildShrineDetails", definitions.guildShrineDetails],
            ["leaderboardTypeDetails", definitions.leaderboardTypeDetails],
            ["levelExperienceTable", definitions.levelExperienceTable],
        ]) {
            if (Object.keys(value).length && (!onlyMissing || !Object.keys(state[key]).length)) state[key] = value;
        }
        return Object.values(definitions).some((value) => Object.keys(value).length > 0);
    }

    function hydrateEconomyDefinitions() {
        if ([state.itemDetails, state.guildBuffDetails, state.guildBuildingDetails, state.guildShrineDetails, state.leaderboardTypeDetails, state.levelExperienceTable].every((value) => Object.keys(value).length)) return;
        try {
            const cached = pageWindow.localStorageUtil && pageWindow.localStorageUtil.getInitClientData?.();
            if (cached) applyEconomyDefinitions(cached, true);
        } catch (_error) {
            // The game's cache helper is optional; the WebSocket and local cache paths remain available.
        }
        try {
            const cached = pageWindow.localStorage.getItem("initClientData");
            if (cached) applyEconomyDefinitions(cached, true);
        } catch (_error) {
            // Storage may be disabled or use a different format.
        }
    }

    async function refreshMarketData(force = false) {
        if (state.marketLoading) return;
        const cached = readMarketCache();
        if (!force && cached && Date.now() - cached.fetchedAt < MARKET_REFRESH_MS) {
            queueRender();
            return;
        }
        if (typeof pageWindow.fetch !== "function") {
            state.marketError = "Market fetch is unavailable in this browser.";
            queueRender();
            return;
        }

        state.marketLoading = true;
        state.marketError = "";
        queueRender();
        try {
            const response = await pageWindow.fetch(getMarketDataUrl(), {
                method: "GET",
                credentials: "omit",
                cache: "no-store",
            });
            if (!response.ok) throw new Error(`Market request failed (${response.status})`);
            const payload = await response.json();
            const fetchedAt = Date.now();
            if (!applyMarketData(payload, fetchedAt)) throw new Error("Market response was missing marketData");
            writeMarketCache(payload, fetchedAt);
        } catch (error) {
            state.marketError = error && error.message ? error.message : "Market prices could not be loaded.";
            console.warn("[MWI Guild Monitor] Could not load official market prices.", error);
        } finally {
            state.marketLoading = false;
            queueRender();
        }
    }

    function guildKey(guild = state.guild) {
        if (!guild) return "unknown";
        return String(guild.id ?? Core.normalizeName(guild.name) ?? "unknown");
    }

    function ensureGuildStore() {
        const store = readStore();
        const key = guildKey();
        const previous = store.guilds[key] || {};
        store.guilds[key] = {
            name: state.guild && state.guild.name ? state.guild.name : previous.name || "Unknown guild",
            profiles: previous.profiles || {},
            snapshots: Array.isArray(previous.snapshots) ? previous.snapshots : [],
            auraAssignments: previous.auraAssignments || {},
            auraMinCombatLevel: Number.isSafeInteger(previous.auraMinCombatLevel) && previous.auraMinCombatLevel >= 0 ? previous.auraMinCombatLevel : 100,
            iconTargetItemHrid: typeof previous.iconTargetItemHrid === "string" ? previous.iconTargetItemHrid : "",
            trialHistory: previous.trialHistory || {},
            trialPlans: previous.trialPlans || {},
            guildPointsHistory: Array.isArray(previous.guildPointsHistory) ? previous.guildPointsHistory : [],
            guildExperienceHistory: Array.isArray(previous.guildExperienceHistory) ? previous.guildExperienceHistory : [],
            leaderboards: previous.leaderboards || {},
        };
        state.guildStore = store.guilds[key];
        return { store, key };
    }

    function captureTrialParticipation(observedAt = Date.now()) {
        if (!state.guild) return;
        const roster = Core.normalizeRoster(state.guildCharacterMap, state.guildSharableCharacterMap);
        const { store, key } = ensureGuildStore();
        const weekStart = Core.resolveGuildWeekStart(state.guild, observedAt);
        if (roster.length) {
            const aggregate = Core.aggregateGuild(roster, store.guilds[key].profiles, state.skillDetails);
            store.guilds[key].trialHistory = Core.recordWeeklyTrialParticipation(
                store.guilds[key].trialHistory,
                aggregate,
                weekStart,
                observedAt,
            );
        }
        store.guilds[key].trialHistory = Core.recordWeeklyTrialResults(
            store.guilds[key].trialHistory,
            state.guild.currentTrialsData,
            state.guildWeeklyTrialSet,
            weekStart,
            observedAt,
        );
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function captureGuildPoints(observedAt = Date.now()) {
        if (!state.guild) return;
        const { store, key } = ensureGuildStore();
        const previous = store.guilds[key].guildPointsHistory;
        const next = Core.recordGuildPointsHistory(previous, state.guild, observedAt);
        const previousExperience = store.guilds[key].guildExperienceHistory;
        const nextExperience = Core.recordGuildExperienceHistory(previousExperience, state.guild, observedAt);
        if (next === previous && nextExperience === previousExperience) return;
        store.guilds[key].guildPointsHistory = next;
        store.guilds[key].guildExperienceHistory = nextExperience;
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function captureLeaderboard(message, observedAt = Date.now()) {
        if (!state.guild) return;
        const { store, key } = ensureGuildStore();
        const roster = Core.normalizeRoster(state.guildCharacterMap, state.guildSharableCharacterMap);
        const previous = store.guilds[key].leaderboards;
        const next = Core.recordLeaderboardObservation(previous, message, state.guild, roster, state.leaderboardTypeDetails, observedAt);
        if (next === previous) return;
        store.guilds[key].leaderboards = next;
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function setAuraAssignment(memberId, auraHrid) {
        if (!state.guild) return;
        const { store, key } = ensureGuildStore();
        if (auraHrid !== "__auto__") {
            store.guilds[key].auraAssignments[String(memberId)] = {
                auraHrid,
                updatedAt: Date.now(),
            };
        } else {
            delete store.guilds[key].auraAssignments[String(memberId)];
        }
        writeStore(store);
        state.guildStore = store.guilds[key];
        state.trialRevision += 1;
    }

    function setAuraMinCombatLevel(value) {
        if (!state.guild || !/^\d+$/.test(value)) return;
        const level = Number(value);
        if (!Number.isSafeInteger(level)) return;
        const { store, key } = ensureGuildStore();
        store.guilds[key].auraMinCombatLevel = level;
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function setIconTargetItem(itemHrid) {
        if (!state.guild) return;
        if (itemHrid && !currentGuildEconomy().credits.some((credit) => credit.options.some((option) => option.itemHrid === itemHrid))) return;
        const { store, key } = ensureGuildStore();
        store.guilds[key].iconTargetItemHrid = itemHrid;
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function saveProfile(profile) {
        const normalized = Core.normalizeProfile(profile);
        if (!normalized || !state.guild) return false;

        const roster = Core.normalizeRoster(state.guildCharacterMap, state.guildSharableCharacterMap);
        const member = roster.find((entry) =>
            (normalized.id && entry.id === normalized.id) ||
            (normalized.name && Core.normalizeName(entry.name) === Core.normalizeName(normalized.name)),
        );

        if (!member) return false;

        const { store, key } = ensureGuildStore();
        const profileKey = member.id || Core.normalizeName(member.name);
        store.guilds[key].profiles[profileKey] = {
            ...normalized,
            id: member.id,
            name: member.name,
        };
        writeStore(store);
        state.guildStore = store.guilds[key];
        return true;
    }

    function mergeOwnSkillUpdates(updates) {
        if (!state.ownCharacter || !Array.isArray(updates) || updates.length === 0) return;
        const { store, key } = ensureGuildStore();
        const profileKey = String(state.ownCharacter.id || Core.normalizeName(state.ownCharacter.name));
        const profile = store.guilds[key].profiles[profileKey];
        if (!profile) return;

        const skillMap = new Map(profile.skills.map((skill) => [skill.skillHrid, skill]));
        Core.normalizeSkills(updates).forEach((skill) => skillMap.set(skill.skillHrid, skill));
        profile.skills = [...skillMap.values()];
        profile.capturedAt = Date.now();
        writeStore(store);
        state.guildStore = store.guilds[key];
    }

    function handleGameMessage(message) {
        if (!message || typeof message !== "object") return;
        state.lastMessageAt = Date.now();

        switch (message.type) {
            case "init_client_data":
                state.skillDetails = message.skillDetailMap || message.skillDetailDict || state.skillDetails;
                state.guildTrialDetails = message.guildTrialDetailMap || state.guildTrialDetails;
                applyEconomyDefinitions(message);
                void refreshMarketData();
                break;
            case "init_character_data":
                applyEconomyDefinitions(message);
                state.guild = message.guild || null;
                state.guildTrialScheduleHourOffset = message.guildTrialScheduleHourOffset ?? null;
                state.guildCharacterMap = message.guildCharacterMap || {};
                state.guildSharableCharacterMap = message.guildSharableCharacterMap || {};
                state.guildTrialSignupLevelMap = message.guildTrialSignupLevelMap || {};
                state.guildWeeklyTrialSet = message.guildWeeklyTrialSet || { skillHrids: [], combatHrids: [] };
                state.guildBuildingLevels = message.guildBuildingLevelMap || state.guildBuildingLevels;
                state.ownCharacter = message.character || null;
                if (state.guild) {
                    ensureGuildStore();
                    saveProfile({
                        characterID: message.character && message.character.id,
                        characterName: message.character && message.character.name,
                        sharableCharacter: message.character,
                        characterSkills: message.characterSkills,
                    });
                }
                state.guildBuffLevels = Core.extractGuildBuffLevels(message, state.guildBuffLevels);
                break;
            case "guild_updated":
                state.guild = message.guild || null;
                state.guildTrialScheduleHourOffset = message.guildTrialScheduleHourOffset ?? state.guildTrialScheduleHourOffset;
                state.guildWeeklyTrialSet = message.guildWeeklyTrialSet || state.guildWeeklyTrialSet;
                state.guildBuildingLevels = message.guildBuildingLevelMap || state.guildBuildingLevels;
                state.guildBuffLevels = Core.extractGuildBuffLevels(message, state.guildBuffLevels);
                if (state.guild) ensureGuildStore();
                break;
            case "leaderboard_updated":
                captureLeaderboard(message);
                break;
            case "guild_characters_updated":
                state.guildCharacterMap = message.guildCharacterMap || {};
                state.guildSharableCharacterMap = message.guildSharableCharacterMap || {};
                state.guildTrialSignupLevelMap = message.guildTrialSignupLevelMap || {};
                break;
            case "guild_trial_signup_updated": {
                const id = String(message.characterId);
                const existing = state.guildCharacterMap[id] || state.guildCharacterMap[message.characterId];
                if (existing) {
                    state.guildCharacterMap = {
                        ...state.guildCharacterMap,
                        [id]: {
                            ...existing,
                            signedUpSkillingTrialHrid: message.signedUpSkillingTrialHrid || "",
                            signedUpSkillingLoadoutID: message.signedUpSkillingLoadoutID || 0,
                            signedUpCombatTrialHrid: message.signedUpCombatTrialHrid || "",
                            signedUpCombatLoadoutID: message.signedUpCombatLoadoutID || 0,
                            signedUpCombatRoleHrid: message.signedUpCombatRoleHrid || "",
                            signupWeekStartAt: message.signupWeekStartAt || null,
                        },
                    };
                }
                state.guildTrialSignupLevelMap = {
                    ...state.guildTrialSignupLevelMap,
                    [id]: message.trialSignupLevels || {},
                };
                break;
            }
            case "profile_shared":
                saveProfile(message.profile);
                break;
            case "skills_updated":
                mergeOwnSkillUpdates(message.endCharacterSkills || []);
                break;
            case "market_item_values_updated":
                state.marketItemValues = message.marketItemValues || state.marketItemValues;
                break;
            case "guild_buffs_updated":
                state.guildBuffLevels = Core.extractGuildBuffLevels(message, state.guildBuffLevels);
                break;
            default:
                return;
        }

        if (["init_character_data", "guild_updated", "guild_characters_updated", "guild_trial_signup_updated"].includes(message.type)) {
            captureTrialParticipation();
        }
        if (message.type === "init_character_data" || message.type === "guild_updated") captureGuildPoints();

        if (message.type !== "market_item_values_updated" && message.type !== "guild_buffs_updated") {
            state.trialRevision += 1;
        }
        queueRender();
    }

    function installWebSocketObserver() {
        const prototype = pageWindow.MessageEvent && pageWindow.MessageEvent.prototype;
        const descriptor = prototype && Object.getOwnPropertyDescriptor(prototype, "data");
        if (!descriptor || typeof descriptor.get !== "function") {
            console.warn("[MWI Guild Monitor] MessageEvent.data could not be observed.");
            return;
        }

        const originalGet = descriptor.get;
        const seenEvents = new WeakSet();

        Object.defineProperty(prototype, "data", {
            ...descriptor,
            get: function guildMonitorDataGetter() {
                const value = originalGet.call(this);

                try {
                    const socket = this.currentTarget;
                    const isGameSocket = socket instanceof pageWindow.WebSocket &&
                        /api(?:-test)?\.milkywayidle(?:cn)?\.com\/ws/i.test(String(socket.url || ""));

                    if (isGameSocket && typeof value === "string" && !seenEvents.has(this)) {
                        seenEvents.add(this);
                        const parsed = JSON.parse(value);
                        queueMicrotask(() => handleGameMessage(parsed));
                    }
                } catch (_error) {
                    // The game may also receive non-JSON messages. They are irrelevant here.
                }

                return value;
            },
        });
    }

    function injectStyles() {
        if (document.getElementById(`${SCRIPT_ID}-styles`)) return;
        const style = document.createElement("style");
        style.id = `${SCRIPT_ID}-styles`;
        style.textContent = `
            #${SCRIPT_ID}-button {
                position: fixed; right: 16px; bottom: 18px; z-index: 2147483645;
                width: 44px; height: 44px; border: 1px solid #5d7397; border-radius: 6px;
                background: #18243a; color: #f4f7fb; font: 700 15px/1 system-ui, sans-serif;
                box-shadow: 0 6px 18px rgba(0,0,0,.35); cursor: pointer;
            }
            #${SCRIPT_ID}-button:hover { background: #223453; }
            #${SCRIPT_ID}-button:focus-visible { outline: 2px solid #77d2b2; outline-offset: 2px; }
            #${SCRIPT_ID}-button[data-alert="true"]::after {
                content: ""; position: absolute; right: 5px; top: 5px; width: 7px; height: 7px;
                border-radius: 50%; background: #f5b642;
            }
            #${SCRIPT_ID}-panel {
                position: fixed; top: 12px; right: 12px; bottom: 12px; z-index: 2147483646;
                width: min(860px, calc(100vw - 24px)); color: #e9eef7; background: #101827;
                border: 1px solid #40516f; border-radius: 8px; box-shadow: 0 18px 50px rgba(0,0,0,.55);
                font: 13px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                display: flex; flex-direction: column; overflow: hidden;
            }
            #${SCRIPT_ID}-panel[hidden] { display: none; }
            #${SCRIPT_ID}-panel, #${SCRIPT_ID}-panel * { box-sizing: border-box; }
            .mwigm-header { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid #31415c; }
            .mwigm-title { min-width: 0; flex: 1; }
            .mwigm-title strong { display: block; font-size: 16px; color: #fff; }
            .mwigm-title strong small { margin-left: 6px; color: #7f91aa; font-size: 10px; font-weight: 500; }
            .mwigm-title span { display: block; color: #aab7ca; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .mwigm-icon-button { width: 32px; height: 32px; padding: 0; border: 1px solid #526580; border-radius: 5px; background: #1a2740; color: #eef3fa; cursor: pointer; font-size: 18px; }
            .mwigm-icon-button:hover { background: #253756; }
            .mwigm-status { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-bottom: 1px solid #31415c; background: #141f33; }
            .mwigm-metric { padding: 10px 12px; border-right: 1px solid #31415c; min-width: 0; }
            .mwigm-metric:last-child { border-right: 0; }
            .mwigm-metric-label { color: #9cabc0; font-size: 11px; text-transform: uppercase; }
            .mwigm-metric-value { display: block; margin-top: 2px; color: #fff; font-size: 18px; font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
            .mwigm-content > .mwigm-status { margin: 12px 12px 4px; border: 1px solid #2c3c56; border-radius: 6px; background: #121c2e; overflow: hidden; }
            .mwigm-content > .mwigm-status .mwigm-metric { padding: 8px 12px; border-right-color: #2c3c56; }
            .mwigm-content > .mwigm-status .mwigm-metric-label { font-size: 10px; letter-spacing: .02em; }
            .mwigm-content > .mwigm-status .mwigm-metric-value { font-size: 16px; color: #e9f0f8; }
            .mwigm-tabs { display: flex; flex: 0 0 auto; gap: 2px; padding: 8px 10px 0; overflow-x: auto; scrollbar-width: thin; border-bottom: 1px solid #31415c; background: #101827; }
            .mwigm-tab { flex: 0 0 auto; min-height: 34px; padding: 7px 11px; border: 0; border-bottom: 2px solid transparent; border-radius: 5px 5px 0 0; background: transparent; color: #aebbd0; cursor: pointer; font: inherit; }
            .mwigm-tab:hover { color: #e9eef7; background: #172238; }
            .mwigm-tab[aria-selected="true"] { color: #fff; font-weight: 600; border-bottom-color: #66c7a5; background: #162336; }
            #${SCRIPT_ID}-panel :is(button, input, select, summary):focus-visible { outline: 2px solid #77d2b2; outline-offset: 1px; }
            #${SCRIPT_ID}-panel .mwigm-tab:focus-visible { outline-offset: -2px; }
            .mwigm-command:disabled, .mwigm-command:disabled:hover { opacity: .45; cursor: not-allowed; background: #1a2942; }
            .mwigm-command-primary:disabled, .mwigm-command-primary:disabled:hover { background: #17634f; }
            .mwigm-input::placeholder { color: #7f8fa6; }
            .mwigm-input:hover, .mwigm-select:hover { border-color: #6a7f9f; }
            .mwigm-select { cursor: pointer; }
            .mwigm-toolbar { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #263651; }
            .mwigm-input, .mwigm-select { min-width: 0; height: 32px; border: 1px solid #526580; border-radius: 5px; background: #0c1422; color: #f3f6fa; padding: 5px 8px; }
            .mwigm-input { flex: 1; }
            .mwigm-command { height: 32px; border: 1px solid #526580; border-radius: 5px; background: #1a2942; color: #f1f5fb; padding: 5px 10px; cursor: pointer; white-space: nowrap; }
            .mwigm-command:hover { background: #263a5d; }
            .mwigm-command-primary { border-color: #4c9b82; background: #17634f; }
            .mwigm-command-primary:hover { background: #1d775f; }
            .mwigm-profile-button { flex: 0 0 auto; height: 26px; padding: 3px 8px; font-size: 11px; }
            .mwigm-unsigned-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 6px; }
            .mwigm-unsigned-member { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 3px 3px 3px 8px; border: 1px solid rgba(226, 168, 75, 0.35); border-radius: 4px; }
            .mwigm-unsigned-member .mwigm-member-name { min-width: 0; overflow-wrap: anywhere; }
            .mwigm-chat-draft-notice { margin-top: 6px; font-weight: 600; }
            .mwigm-recruit-button { flex: 0 0 auto; }
            .mwigm-recruit-notice { display: flex; align-items: center; gap: 10px; }
            .mwigm-recruit-notice > span { flex: 1; min-width: 0; }
            .mwigm-missing-member-heading { display: flex; align-items: center; gap: 6px; width: 100%; }
            .mwigm-missing-member-heading .mwigm-member-name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
            .mwigm-content { min-height: 0; flex: 1; overflow: auto; overscroll-behavior: contain; }
            .mwigm-table { width: 100%; min-width: 680px; border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
            .mwigm-table th { position: sticky; top: 0; z-index: 1; padding: 8px 10px; background: #1c293b; color: #c4d0df; font-weight: 600; text-align: right; border-bottom: 1px solid #52637c; white-space: normal; }
            .mwigm-table th:first-child { text-align: left; }
            .mwigm-table td { padding: 9px 10px; border-bottom: 1px solid #2b3a50; text-align: right; vertical-align: top; white-space: normal; overflow-wrap: anywhere; }
            .mwigm-table td:first-child { text-align: left; }
            .mwigm-table td.mwigm-no-results { padding: 20px 12px; color: #9eafc2; text-align: center; }
            .mwigm-table tbody tr:nth-child(even) { background: #141f2d; }
            .mwigm-table tbody tr:hover { background: #213044; }
            .mwigm-members-table { min-width: 820px; }
            .mwigm-guild-table { min-width: 780px; }
            .mwigm-building-costs { margin-top: 4px; color: #9eafc2; font-size: 11px; }
            .mwigm-building-costs summary { cursor: pointer; width: max-content; color: #77d2b2; }
            .mwigm-building-costs summary:focus-visible { outline: 2px solid #77d2b2; }
            .mwigm-building-cost-list { display: block; margin: 5px 0 0 15px; line-height: 1.5; }
            .mwigm-skill-list { border-top: 1px solid #31415c; }
            .mwigm-skill-row { display: grid; grid-template-columns: minmax(190px, 1.6fr) repeat(4, minmax(58px, .5fr)); border-bottom: 1px solid #2b3a53; }
            .mwigm-skill-primary, .mwigm-skill-stat { min-width: 0; padding: 9px 10px; }
            .mwigm-skill-primary { display: flex; flex-direction: column; justify-content: center; }
            .mwigm-skill-primary span { color: #92a2b9; font-size: 11px; white-space: normal; }
            .mwigm-skill-stat { border-left: 1px solid #2b3a53; text-align: right; }
            .mwigm-skill-stat > span { display: block; color: #92a2b9; font-size: 10px; }
            .mwigm-skill-stat > strong { display: block; margin-top: 2px; color: #f5f8fc; font-size: 14px; font-variant-numeric: tabular-nums; }
            .mwigm-skill-stat .mwigm-subtext { overflow-wrap: anywhere; }
            .mwigm-skill-row:hover { background: #17243a; }
            .mwigm-skill-name, .mwigm-member-name { color: #f6f8fc; font-weight: 600; }
            .mwigm-skill-heading { display: flex; align-items: center; gap: 5px; min-width: 0; }
            .mwigm-skill-primary .mwigm-skill-icon { flex: 0 0 19px; color: #f6f8fc; font: 16px/1.2 "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif; text-align: center; }
            .mwigm-skill-primary .mwigm-skill-name { color: #f6f8fc; font-size: 12px; overflow-wrap: anywhere; }
            .mwigm-member-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; white-space: normal; }
            .mwigm-subtext { color: #92a2b9; font-size: 11px; }
            .mwigm-up { color: #68d5a9; }
            .mwigm-muted { color: #93a2b7; }
            .mwigm-missing { color: #f1bd67; }
            .mwigm-notice { margin: 12px; padding: 10px 12px; border-left: 3px solid #e2a84b; border-radius: 0 6px 6px 0; background: #292419; color: #f0e4cf; }
            .mwigm-notice-info { border-left-color: #61b99a; background: #172a29; color: #d5e9e1; }
            .mwigm-notice .mwigm-command { margin-top: 8px; }
            .mwigm-empty { padding: 44px 22px; text-align: center; color: #a8b5c8; }
            .mwigm-empty strong { display: block; color: #edf2f8; font-size: 15px; margin-bottom: 5px; }
            .mwigm-list { margin: 0; padding: 0; list-style: none; }
            .mwigm-list li { display: flex; gap: 10px; align-items: center; padding: 9px 12px; border-bottom: 1px solid #24334b; }
            .mwigm-list li > span:first-child { flex: 1; min-width: 0; }
            .mwigm-section-title { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; padding: 18px 12px 8px; border-bottom: 1px solid #40516a; color: #f3f6fb; font-size: 14px; font-weight: 650; }
            .mwigm-section-title::before { content: ""; align-self: center; flex: 0 0 3px; height: 14px; margin-right: -6px; border-radius: 2px; background: #66c7a5; }
            .mwigm-section-title > span { margin-left: auto; }
            .mwigm-section-title span { color: #8fa0b7; font-size: 11px; font-weight: 400; }
            .mwigm-trial-name { font-weight: 650; color: #f4f7fb; }
            .mwigm-trial-type { color: #9aacc0; font-size: 10px; text-transform: uppercase; font-weight: 650; }
            #${SCRIPT_ID}-panel .mwigm-trial-signed, #${SCRIPT_ID}-panel .mwigm-trial-none { font-weight: 650; }
            #${SCRIPT_ID}-panel .mwigm-trial-signed { color: #77d2b2; }
            #${SCRIPT_ID}-panel .mwigm-trial-none { color: #f19a91; }
            #${SCRIPT_ID}-panel .mwigm-trial-signed::before, #${SCRIPT_ID}-panel .mwigm-trial-none::before { content: ""; display: inline-block; width: 6px; height: 6px; margin: 0 5px 1px 7px; border-radius: 50%; background: currentColor; }
            .mwigm-roster-names { display: block; margin-top: 3px; line-height: 1.35; }
            .mwigm-plan-table .mwigm-subtext { display: block; margin-top: 2px; }
            .mwigm-plan-table td:first-child { min-width: 110px; max-width: 220px; overflow-wrap: anywhere; }
            .mwigm-chip { display: inline-block; padding: 1px 5px; border: 1px solid #536681; border-radius: 4px; color: #bdc9d9; font-size: 11px; white-space: nowrap; }
            .mwigm-table .mwigm-chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
            .mwigm-chip-good { border-color: #3f9076; color: #77d2b2; }
            .mwigm-chip-warn { border-color: #9d7335; color: #efbd70; }
            .mwigm-chip-alert { border-color: #a34f4f; color: #f19a91; }
            .mwigm-member-skills { display: block; color: #aebbd0; font-size: 11px; }
            .mwigm-aura-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); border-bottom: 1px solid #31415c; }
            .mwigm-utility-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-bottom: 1px solid #31415c; }
            .mwigm-aura-summary { min-width: 0; padding: 9px 8px; border-right: 1px solid #31415c; text-align: center; }
            .mwigm-aura-summary:last-child { border-right: 0; }
            .mwigm-aura-summary strong { display: block; color: #f5f8fc; }
            .mwigm-aura-summary span { color: #8fa0b7; font-size: 10px; }
            .mwigm-aura-filter { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #31415c; }
            .mwigm-aura-filter label { color: #c4d0df; font-size: 12px; font-weight: 650; }
            .mwigm-aura-filter input { width: 72px; height: 30px; border: 1px solid #526580; border-radius: 5px; background: #0c1422; color: #f3f6fa; padding: 4px 7px; }
            .mwigm-aura-filter span { color: #8fa0b7; font-size: 11px; }
            .mwigm-aura-select { width: 100%; min-width: 110px; height: 30px; border: 1px solid #526580; border-radius: 5px; background: #0c1422; color: #f3f6fa; padding: 4px 7px; }
            .mwigm-aura-table, .mwigm-aura-coverage { min-width: 760px; }
            .mwigm-utility-coverage { min-width: 520px; }
            .mwigm-aura-missing { color: #efbd70; }
            .mwigm-aura-duplicate { color: #ef8f82; }
            .mwigm-economy-table { min-width: 800px; }
            .mwigm-slot-track { height: 5px; margin-top: 5px; background: #334158; border-radius: 3px; overflow: hidden; }
            .mwigm-slot-fill { height: 100%; background: #68d5a9; }
            .mwigm-slot-fill[data-near="true"] { background: #efbd70; }
            .mwigm-shrine-table { min-width: 860px; }
            .mwigm-result-week { border-bottom: 1px solid #35445b; }
            .mwigm-result-week > summary { padding: 12px 14px; background: #172438; color: #f3f6fb; cursor: pointer; font-weight: 650; }
            .mwigm-result-week > summary:hover, .mwigm-result-week[open] > summary { background: #213348; }
            .mwigm-result-week > summary:focus-visible { outline: 2px solid #68d5a9; outline-offset: -2px; }
            .mwigm-result-summary-meta { margin-left: 8px; color: #aebdd0; font-size: 11px; font-weight: 400; }
            .mwigm-shrine-group { border-bottom: 1px solid #35445b; }
            .mwigm-shrine-group > summary { padding: 12px 14px; background: #172438; color: #f3f6fb; cursor: pointer; font-weight: 650; }
            .mwigm-shrine-group > summary:hover, .mwigm-shrine-group[open] > summary { background: #213348; }
            .mwigm-shrine-group > summary:focus-visible { outline: 2px solid #68d5a9; outline-offset: -2px; }
            .mwigm-shrine-summary-meta { margin-left: 8px; color: #aebdd0; font-size: 11px; font-weight: 400; }
            .mwigm-shrine-table-scroll { max-width: 100%; overflow-x: auto; }
            .mwigm-price-source { color: #8fa0b7; font-size: 10px; text-transform: uppercase; }
            .mwigm-price-best { color: #77d2b2; }
            .mwigm-icon-target-control { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 10px 12px; }
            .mwigm-icon-target-control label { color: #c4d0df; font-size: 12px; font-weight: 650; }
            .mwigm-icon-target-control .mwigm-select { flex: 1; max-width: 340px; }
            .mwigm-icon-target-summary { display: grid; grid-template-columns: 1.1fr 1.2fr 1.4fr .8fr .9fr 1.5fr; border-top: 1px solid #31415c; border-bottom: 1px solid #31415c; }
            .mwigm-icon-target-field { min-width: 0; padding: 9px 10px; border-right: 1px solid #31415c; overflow-wrap: anywhere; }
            .mwigm-icon-target-field:last-child { border-right: 0; }
            .mwigm-icon-target-field > span { display: block; color: #92a2b9; font-size: 10px; }
            .mwigm-icon-target-field > strong, .mwigm-icon-target-value { display: block; margin-top: 4px; color: #f5f8fc; font-size: 12px; font-weight: 650; }
            .mwigm-icon-target-value .mwigm-subtext { display: block; font-size: 10px; font-weight: 400; }
            .mwigm-icon-target-value .mwigm-price-source { display: block; }
            .mwigm-icon-target-empty { padding: 13px 12px; border-top: 1px solid #31415c; border-bottom: 1px solid #31415c; color: #9eafc2; }
            .mwigm-purchased { color: #77d2b2; }
            .mwigm-footer { padding: 8px 12px; color: #8190a6; font-size: 11px; border-top: 1px solid #31415c; }
            @media (max-width: 900px) {
                .mwigm-table-scroll { max-width: 100%; overflow-x: auto; scrollbar-width: thin; }
                .mwigm-table-scroll .mwigm-table :is(th, td):first-child:not([colspan]) { position: sticky; left: 0; z-index: 1; background: #101827; box-shadow: 1px 0 0 #2b3a50; }
                .mwigm-table-scroll .mwigm-table th:first-child:not([colspan]) { z-index: 2; background: #1c293b; }
                .mwigm-table-scroll .mwigm-table tbody tr:nth-child(even) td:first-child { background: #141f2d; }
                .mwigm-table-scroll .mwigm-table tbody tr:hover td:first-child { background: #213044; }
                .mwigm-table-scroll .mwigm-table td.mwigm-no-results { text-align: left; }
            }
            @media (max-width: 620px) {
                #${SCRIPT_ID}-panel { top: 0; right: 0; bottom: 0; width: 100vw; border-radius: 0; }
                .mwigm-header { padding: 10px 12px; }
                .mwigm-header + .mwigm-status .mwigm-metric { padding: 7px 8px; }
                .mwigm-header + .mwigm-status .mwigm-metric-label { font-size: 9px; }
                .mwigm-header + .mwigm-status .mwigm-metric-value { font-size: 15px; }
                .mwigm-content > .mwigm-status { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                .mwigm-content > .mwigm-status .mwigm-metric:nth-child(2n) { border-right: 0; }
                .mwigm-content > .mwigm-status .mwigm-metric:nth-child(-n+2) { border-bottom: 1px solid #2c3c56; }
                .mwigm-tabs { flex-wrap: wrap; padding: 6px 8px 0; }
                .mwigm-tab { min-height: 30px; padding: 5px 9px; }
                .mwigm-toolbar { flex-wrap: wrap; }
                .mwigm-input { flex-basis: 100%; }
                .mwigm-select { flex: 1 1 auto; }
                .mwigm-result-summary-meta { display: block; margin-left: 16px; }
                .mwigm-icon-target-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                .mwigm-icon-target-field:nth-child(even) { border-right: 0; }
                .mwigm-icon-target-field:nth-child(-n+4) { border-bottom: 1px solid #31415c; }
                .mwigm-skill-row { grid-template-columns: repeat(4, minmax(0, 1fr)); }
                .mwigm-skill-primary { grid-column: 1 / -1; }
                .mwigm-aura-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                .mwigm-aura-summary { border-bottom: 1px solid #31415c; }
                .mwigm-aura-table { min-width: 0; }
                .mwigm-aura-table th:nth-child(3), .mwigm-aura-table td:nth-child(3) { display: none; }
                .mwigm-aura-table th:nth-child(4), .mwigm-aura-table td:nth-child(4) { display: none; }
                .mwigm-aura-table th:nth-child(5), .mwigm-aura-table td:nth-child(5),
                .mwigm-aura-coverage th:nth-child(5), .mwigm-aura-coverage td:nth-child(5) { display: table-cell; }
                .mwigm-aura-table th:first-child { width: 29% !important; }
                .mwigm-aura-table th:nth-child(2) { width: 46% !important; }
            }
        `;
        document.head.appendChild(style);
    }

    function createShell() {
        if (document.getElementById(`${SCRIPT_ID}-panel`)) return;
        injectStyles();
        hydrateEconomyDefinitions();
        readMarketCache();

        const button = document.createElement("button");
        button.id = `${SCRIPT_ID}-button`;
        button.type = "button";
        button.textContent = "GM";
        button.title = "Open MWI Guild Monitor";
        button.addEventListener("click", () => {
            state.isOpen = true;
            render();
        });

        const panel = document.createElement("section");
        panel.id = `${SCRIPT_ID}-panel`;
        panel.hidden = true;
        panel.setAttribute("aria-label", "MWI Guild Monitor");
        panel.innerHTML = `
            <header class="mwigm-header">
                <div class="mwigm-title"><strong>Guild Monitor <small>v${SCRIPT_VERSION}</small></strong><span>Waiting for game data</span></div>
                <button class="mwigm-command mwigm-recruit-button" type="button" data-action="recruit-message" title="Fill an empty game chat draft with a recruitment message for the Recruit channel; you review it and press Enter">Recruit message</button>
                <button class="mwigm-icon-button" type="button" data-action="close" title="Close Guild Monitor" aria-label="Close Guild Monitor">&times;</button>
            </header>
            <div class="mwigm-status"></div>
            <nav class="mwigm-tabs" aria-label="Guild Monitor views">
                <button class="mwigm-tab" type="button" data-tab="skills">Skills</button>
                <button class="mwigm-tab" type="button" data-tab="members">Members</button>
                <button class="mwigm-tab" type="button" data-tab="auras">Auras</button>
                <button class="mwigm-tab" type="button" data-tab="trials">Trials</button>
                <button class="mwigm-tab" type="button" data-tab="plan">Skilling plan</button>
                <button class="mwigm-tab" type="button" data-tab="results">Results</button>
                <button class="mwigm-tab" type="button" data-tab="guild">Guild</button>
                <button class="mwigm-tab" type="button" data-tab="shrines">Shrines</button>
                <button class="mwigm-tab" type="button" data-tab="missing">Missing profiles</button>
            </nav>
            <div class="mwigm-toolbar"></div>
            <div class="mwigm-content"></div>
            <footer class="mwigm-footer">No automatic game actions. Guild data stays in this browser; prices come from the official market feed.</footer>
        `;

        panel.addEventListener("click", handlePanelClick);
        panel.addEventListener("input", handlePanelInput);
        panel.addEventListener("change", handlePanelInput);
        document.body.append(button, panel);
        // Keep the trial countdown and 24-hour reminder window current while the Trials tab is open.
        setInterval(() => {
            if (state.isOpen && state.activeTab === "trials" && !panel.contains(document.activeElement)) render();
        }, 60_000);
        render();
    }

    function currentAggregate() {
        const roster = Core.normalizeRoster(state.guildCharacterMap, state.guildSharableCharacterMap);
        const profiles = state.guildStore ? state.guildStore.profiles : {};
        return Core.aggregateGuild(roster, profiles, state.skillDetails);
    }

    function currentTrialAnalysis(aggregate = currentAggregate()) {
        const weekStart = Core.resolveGuildWeekStart(state.guild);
        const cached = state.trialAnalysisCache;
        if (cached && cached.revision === state.trialRevision && cached.weekStart === weekStart) return cached.result;
        const result = Core.analyzeTrials({
            aggregate,
            weeklyTrialSet: state.guildWeeklyTrialSet,
            trialDetails: state.guildTrialDetails,
            signupLevels: state.guildTrialSignupLevelMap,
            trialMinLevels: state.guild && state.guild.trialMinLevelsData,
            guildWeekStartAt: state.guild && state.guild.currentWeekStartAt,
            skillDetails: state.skillDetails,
            auraAssignments: state.guildStore ? state.guildStore.auraAssignments : {},
            buildingLevels: state.guildBuildingLevels,
        });
        state.trialAnalysisCache = { revision: state.trialRevision, weekStart, result };
        return result;
    }

    function currentMemberTracking(aggregate = currentAggregate()) {
        return Core.buildMemberTracking(
            aggregate,
            state.guildStore ? state.guildStore.trialHistory : {},
            Core.resolveGuildWeekStart(state.guild),
        );
    }

    function currentGuildEconomy() {
        return Core.analyzeGuildEconomy({
            itemDetails: state.itemDetails,
            guildBuffDetails: state.guildBuffDetails,
            guildBuffLevels: state.guildBuffLevels,
            marketData: state.marketData,
            marketItemValues: state.marketItemValues,
            iconTargetItemHrid: state.guildStore ? state.guildStore.iconTargetItemHrid : "",
        });
    }

    function render() {
        const panel = document.getElementById(`${SCRIPT_ID}-panel`);
        const button = document.getElementById(`${SCRIPT_ID}-button`);
        if (!panel || !button) return;

        const focusedQuery = document.activeElement && document.activeElement.dataset.control === "query"
            ? { start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd }
            : null;
        panel.hidden = !state.isOpen;
        const aggregate = currentAggregate();
        button.dataset.alert = String(Boolean(state.guild && aggregate.coveredCount < aggregate.memberCount));
        panel.querySelector(".mwigm-title span").textContent = state.guild
            ? state.guild.name || "Current guild"
            : "Open Milky Way Idle and join a guild";
        panel.querySelector(".mwigm-status").innerHTML = renderMetrics(aggregate);
        panel.querySelectorAll(".mwigm-tab").forEach((tab) => {
            tab.setAttribute("aria-selected", String(tab.dataset.tab === state.activeTab));
        });

        const toolbar = panel.querySelector(".mwigm-toolbar");
        const content = panel.querySelector(".mwigm-content");
        toolbar.innerHTML = renderToolbar(aggregate);
        content.innerHTML = renderRecruitNotice() + renderContent(aggregate);
        wrapWideTables(content);
        panel.querySelector(".mwigm-recruit-button").disabled = !state.guild;
        if (focusedQuery) {
            const query = toolbar.querySelector('[data-control="query"]');
            query.focus({ preventScroll: true });
            query.setSelectionRange(focusedQuery.start, focusedQuery.end);
        }
    }

    // Give each wide table its own horizontal scroller so notices, metrics, and headings stay in view on narrow screens.
    function wrapWideTables(container) {
        container.querySelectorAll("table.mwigm-table").forEach((table) => {
            const parent = table.parentElement;
            if (parent.classList.contains("mwigm-table-scroll") || parent.classList.contains("mwigm-shrine-table-scroll")) return;
            const wrapper = document.createElement("div");
            wrapper.className = "mwigm-table-scroll";
            parent.insertBefore(wrapper, table);
            wrapper.appendChild(table);
        });
    }

    function renderMetrics(aggregate) {
        const totalSkill = aggregate.skills.find((skill) => skill.skillHrid === Core.TOTAL_LEVEL_HRID);
        return [
            metric("Members", aggregate.memberCount),
            metric("Profiles", `${aggregate.coveredCount}/${aggregate.memberCount}`),
            metric("Coverage", formatPercent(aggregate.coverage)),
            metric("Avg total", totalSkill ? totalSkill.average.toFixed(1) : "--"),
        ].join("");
    }

    function metric(label, value) {
        return `<div class="mwigm-metric"><span class="mwigm-metric-label">${escapeHtml(label)}</span><span class="mwigm-metric-value">${escapeHtml(value)}</span></div>`;
    }

    function renderToolbar(aggregate) {
        const searchPlaceholder = state.activeTab === "skills" ? "Find a skill" : state.activeTab === "trials" || state.activeTab === "plan" ? "Find a trial or member" : state.activeTab === "auras" ? "Find a member or ability" : state.activeTab === "results" ? "Find a trial or week" : state.activeTab === "guild" ? "Find a building or shrine" : state.activeTab === "shrines" ? "Find a shrine, credit, or item" : "Find a member";
        if (state.activeTab === "results") {
            return `<input class="mwigm-input" data-control="query" type="search" placeholder="${searchPlaceholder}" value="${escapeHtml(state.query)}" aria-label="${searchPlaceholder}">`;
        }
        if (state.activeTab === "shrines") {
            return `
                <input class="mwigm-input" data-control="query" type="search" placeholder="${searchPlaceholder}" value="${escapeHtml(state.query)}" aria-label="${searchPlaceholder}">
                <button class="mwigm-command mwigm-command-primary" type="button" data-action="refresh-market" title="Refresh official prices and reread game economy definitions" ${state.marketLoading ? "disabled" : ""}>${state.marketLoading ? "Refreshing" : "Refresh prices"}</button>
            `;
        }
        if (state.activeTab === "guild") {
            return `<input class="mwigm-input" data-control="query" type="search" placeholder="${searchPlaceholder}" value="${escapeHtml(state.query)}" aria-label="${searchPlaceholder}">
                <select class="mwigm-select" data-control="sort" aria-label="Sort structures">${withSelectedOption('<option value="name">Default order</option><option value="level">Highest level</option><option value="cost">Next cost</option>', state.sort)}</select>`;
        }
        const sortOptions = state.activeTab === "skills"
            ? `<option value="game">Default order</option><option value="name">Skill name</option><option value="average">Highest average</option><option value="median">Highest median</option><option value="max">Highest max</option><option value="min">Lowest min</option>`
            : state.activeTab === "auras"
            ? `<option value="name">Member name</option><option value="aura">Special ability</option><option value="unsigned">Unsigned first</option>`
            : state.activeTab === "members"
            ? `<option value="name">Member name</option><option value="total">Highest total</option><option value="offline">Longest offline</option><option value="missed">Missed last week</option><option value="missedRecent">Most missed (last ${Core.RECENT_TRIAL_WEEKS})</option>`
            : state.activeTab === "missing"
            ? `<option value="freshness">Needs profile / oldest viewed</option><option value="name">Member name</option>`
            : `<option value="name">Member name</option><option value="total">Highest total</option><option value="freshness">Oldest profile</option>`;

        return `
            <input class="mwigm-input" data-control="query" type="search" placeholder="${searchPlaceholder}" value="${escapeHtml(state.query)}" aria-label="${searchPlaceholder}">
            ${state.activeTab === "trials" || state.activeTab === "plan" ? "" : `<select class="mwigm-select" data-control="sort" aria-label="Sort results">${withSelectedOption(sortOptions, state.sort)}</select>`}
            <button class="mwigm-command" type="button" data-action="snapshot" ${aggregate.coveredCount ? "" : "disabled"}>Snapshot</button>
            <button class="mwigm-command mwigm-command-primary" type="button" data-action="export" ${aggregate.coveredCount ? "" : "disabled"}>Export CSV</button>
        `;
    }

    function renderContent(aggregate) {
        if (!state.guild) {
            return emptyState("No guild data yet", "Reload Milky Way Idle after enabling the userscript.");
        }
        if (state.activeTab === "guild") return renderGuild();
        if (!aggregate.memberCount) {
            return emptyState("Waiting for the roster", "Open the Guild panel or reload the game.");
        }
        if (state.activeTab === "members") return renderMembers(aggregate);
        if (state.activeTab === "trials") return renderTrials(aggregate);
        if (state.activeTab === "plan") return renderSkillingPlan(aggregate);
        if (state.activeTab === "results") return renderResults();
        if (state.activeTab === "auras") return renderAuras(aggregate);
        if (state.activeTab === "shrines") return renderShrines();
        if (state.activeTab === "missing") return renderMissing(aggregate);
        return renderSkills(aggregate);
    }

    function renderSkills(aggregate) {
        if (!aggregate.coveredCount) {
            return `${coverageNotice(aggregate)}${emptyState("No profiles captured", "Open a guild member's Profile in the game. Each viewed profile is added automatically.")}`;
        }

        const previous = Core.getPreviousSnapshot(state.guildStore ? state.guildStore.snapshots : []);
        const query = state.query.toLocaleLowerCase();
        let skills = aggregate.skills.filter((skill) => {
            const memberNames = [
                ...skill.maxMembers,
                ...(skill.thresholdCounts[125]?.members.map((member) => member.memberName) || []),
            ].join(" ").toLocaleLowerCase();
            return skill.name.toLocaleLowerCase().includes(query) || memberNames.includes(query);
        });
        skills = sortSkills(skills);
        const rows = skills.map((skill) => {
            const oldValue = previous && previous.skills && previous.skills[skill.skillHrid];
            const delta = oldValue ? skill.average - oldValue.average : null;
            const maxNames = skill.maxMembers.join(", ");
            const thresholds = skill.skillHrid === Core.TOTAL_LEVEL_HRID ? Core.TOTAL_LEVEL_THRESHOLDS : Core.SKILL_THRESHOLDS;
            const thresholdStat = (threshold) => {
                const summary = skill.thresholdCounts[threshold];
                const names = summary.members.map((member) => `${member.memberName} (${member.level})`).join(", ") || "No members";
                return `<div class="mwigm-skill-stat" title="${escapeHtml(names)}"><span>Over ${threshold}</span><strong>${summary.count}</strong></div>`;
            };
            return `
                <div class="mwigm-skill-row" title="Minimum: ${escapeHtml(skill.minMembers.join(", "))}">
                    <div class="mwigm-skill-primary">
                        <div class="mwigm-skill-heading"><span class="mwigm-skill-icon" aria-hidden="true">${Core.getSkillEmoji(skill.skillHrid)}</span><span class="mwigm-skill-name">${escapeHtml(skill.name)}</span></div>
                        <span>${skill.sampleSize} member${skill.sampleSize === 1 ? "" : "s"} · Average ${skill.average.toFixed(1)} · Median ${Number.isFinite(skill.median) ? skill.median.toFixed(1) : "--"} · Minimum ${skill.minLevel}</span>
                        <span title="${escapeHtml(maxNames)}">Highest ${skill.maxLevel} · ${escapeHtml(maxNames)}</span>
                    </div>
                    ${thresholds.map(thresholdStat).join("")}
                    <div class="mwigm-skill-stat"><span>Change</span><strong class="${delta !== null && delta > 0 ? "mwigm-up" : "mwigm-muted"}">${formatDelta(delta)}</strong></div>
                </div>
            `;
        }).join("");

        return `${coverageNotice(aggregate)}${rows ? `<div class="mwigm-skill-list">${rows}</div>` : emptyState("No matching skills", "Try another skill or member name.")}`;
    }

    function renderMembers(aggregate) {
        const tracking = currentMemberTracking(aggregate);
        const trackingById = new Map(tracking.map((entry) => [String(entry.memberId), entry]));
        const medianSuggestionById = new Map(currentTrialAnalysis(aggregate).medianSuggestions.map((entry) => [String(entry.memberId), entry]));
        const weekStart = Core.resolveGuildWeekStart(state.guild);
        const leaderboards = state.guildStore ? state.guildStore.leaderboards : {};
        let members = aggregate.members.filter((member) => member.name.toLocaleLowerCase().includes(state.query.toLocaleLowerCase()));
        members = sortMembers(members, trackingById);
        const offlineCount = tracking.filter((entry) => entry.offlineThreeDays).length;
        const missedCount = tracking.filter((entry) => entry.previousWeekStatus === "missed").length;
        const knownPreviousCount = tracking.filter((entry) => entry.previousWeekStatus !== "unknown").length;
        const hiddenCount = aggregate.members.filter((member) => member.hideOnlineStatus).length;
        const memberNameById = new Map(aggregate.members.map((member) => [String(member.id), member.name]));
        const frequentMisses = tracking.filter((entry) => entry.recentTrials && entry.recentTrials.flagged)
            .sort((left, right) => right.recentTrials.missed - left.recentTrials.missed || String(memberNameById.get(String(left.memberId))).localeCompare(String(memberNameById.get(String(right.memberId)))));
        const frequentMissNotice = frequentMisses.length
            ? `<div class="mwigm-notice"><strong>Missed ${Core.RECENT_TRIAL_MISS_LIMIT}+ of the last ${Core.RECENT_TRIAL_WEEKS} trial weeks (${frequentMisses.length}):</strong> ${frequentMisses.map((entry) => `${escapeHtml(memberNameById.get(String(entry.memberId)) || entry.memberName)} (${entry.recentTrials.missed}/${Core.RECENT_TRIAL_WEEKS})`).join(", ")}
                <span class="mwigm-subtext mwigm-roster-names">Counts weeks with no skilling or combat signup, consecutive or not. Only weeks this browser watched near their end are counted; the current week is not included.</span></div>`
            : "";
        const overview = `
            <div class="mwigm-status">
                ${metric("Offline 3d+", offlineCount)}
                ${metric("No signup last week", missedCount)}
                ${metric("Prior week known", `${knownPreviousCount}/${aggregate.memberCount}`)}
                ${metric("Hidden status", hiddenCount)}
            </div>
            ${frequentMissNotice}
        `;
        const rows = members.map((member) => {
            const profile = member.profile;
            const memberTracking = trackingById.get(String(member.id));
            const trialSuggestion = medianSuggestionById.get(String(member.id));
            const total = profile ? profile.skills.find((skill) => skill.skillHrid === Core.TOTAL_LEVEL_HRID) : null;
            const strongest = Core.strongestSkill(member, state.skillDetails);
            const specialHrid = Core.getEffectiveAuraAssignment(state.guildStore ? state.guildStore.auraAssignments : {}, member);
            const special = Core.getSpecialAbilityDefinition(specialHrid);
            const currentSignup = Core.isCurrentSignup(member, weekStart);
            const signedSkilling = currentSignup && Boolean(member.signedUpSkillingTrialHrid);
            const signedCombat = currentSignup && Boolean(member.signedUpCombatTrialHrid);
            const skillingTrial = signedSkilling ? Core.getTrialName(member.signedUpSkillingTrialHrid, state.guildTrialDetails, state.skillDetails) : "None";
            const combatTrial = signedCombat ? Core.getTrialName(member.signedUpCombatTrialHrid, state.guildTrialDetails, state.skillDetails) : "None";
            const combatLevel = Core.getProfileSkillLevel(member, "/skills/combat");
            const belowCombat100 = Number.isFinite(combatLevel) && combatLevel < 100;
            const belowCombatLabel = belowCombat100 ? `Combat level <100 (Lv ${combatLevel})` : "";
            const combatDisplay = signedCombat ? combatTrial : belowCombat100 ? belowCombatLabel : "None";
            const activity = member.isOnline
                ? "Online"
                : member.hideOnlineStatus
                ? "Status hidden"
                : memberTracking && memberTracking.offlineDurationMs !== null
                ? `Offline ${formatElapsedDuration(memberTracking.offlineDurationMs)}`
                : "Offline time unknown";
            const previousWeekStatus = memberTracking ? memberTracking.previousWeekStatus : "unknown";
            const previousWeekLabel = previousWeekStatus === "missed" ? "No signup" : previousWeekStatus === "participated" ? "Signed" : "Unknown";
            const previousWeekClass = previousWeekStatus === "missed" ? "mwigm-chip-alert" : previousWeekStatus === "participated" ? "mwigm-chip-good" : "";
            const recent = memberTracking && memberTracking.recentTrials;
            const recentTitle = recent ? recent.statuses.map((status, index) => `${index + 1} week${index ? "s" : ""} ago: ${status === "missed" ? "no signup" : status === "participated" ? "signed" : "unknown"}`).join(" · ") : "";
            const recentLine = recent
                ? `<span class="mwigm-subtext mwigm-roster-names" title="${escapeHtml(recentTitle)}">${recent.flagged ? `<span class="mwigm-chip mwigm-chip-alert">Missed ${recent.missed} of last ${recent.weeks}</span>` : `Missed ${recent.missed} of last ${recent.weeks}`}${recent.known < recent.weeks ? ` · ${recent.weeks - recent.known} unknown` : ""}</span>`
                : "";
            const trialChoices = trialSuggestion
                ? `${renderMemberTrialChoice(trialSuggestion.first, "1st", "mwigm-chip-good")}${trialSuggestion.second ? renderMemberTrialChoice(trialSuggestion.second, "2nd", "") : ""}`
                : "";
            const topSpots = Core.getMemberLeaderboardSpots(leaderboards, member);
            const leaderboardLine = topSpots.length
                ? `<span class="mwigm-member-skills">Observed top 100: ${topSpots.map((spot) => `<span class="mwigm-chip mwigm-chip-good" title="${escapeHtml(`${Core.prettifyHrid(spot.type)} leaderboard · ${spot.filter} · seen ${new Date(spot.observedAt).toLocaleString()}`)}">${escapeHtml(Core.getSkillName(`/skills/${spot.category}`, state.skillDetails))} #${spot.rank}</span>`).join(" ")}</span>`
                : "";
            return `
                <tr>
                    <td><span class="mwigm-member-heading"><span class="mwigm-member-name">${escapeHtml(member.name)}</span>${trialChoices}${memberTracking && memberTracking.offlineThreeDays ? `<span class="mwigm-chip mwigm-chip-alert">Offline 3d+</span>` : ""}${recent && recent.flagged ? `<span class="mwigm-chip mwigm-chip-alert" title="${escapeHtml(recentTitle)}">Missed ${recent.missed}/${recent.weeks} trials</span>` : ""}</span><span class="mwigm-subtext">${escapeHtml(Core.prettifyHrid(member.role))} · ${escapeHtml(activity)}</span>${strongest ? `<span class="mwigm-member-skills">Best: ${escapeHtml(strongest.name)} ${strongest.level}</span>` : ""}${special ? `<span class="mwigm-member-skills">Special: ${escapeHtml(special.name)}</span>` : ""}${leaderboardLine}</td>
                    <td>${total ? total.level : "--"}</td>
                    <td>${formatNumber(member.experience)}</td>
                    <td>${formatNumber(member.weeklyExperience)}</td>
                    <td title="Skilling: ${escapeHtml(skillingTrial)} · Combat: ${escapeHtml(combatTrial)}${belowCombat100 ? ` · Captured ${escapeHtml(belowCombatLabel)}` : ""}${currentSignup && member.signedUpCombatRoleHrid ? ` · ${escapeHtml(Core.prettifyHrid(member.signedUpCombatRoleHrid))}` : ""}"><span class="mwigm-trial-type">Skill</span><span class="${signedSkilling ? "mwigm-trial-signed" : "mwigm-trial-none"}">${escapeHtml(skillingTrial)}</span><br><span class="mwigm-trial-type">Combat</span><span class="${signedCombat || belowCombat100 ? "mwigm-trial-signed" : "mwigm-trial-none"}">${escapeHtml(combatDisplay)}</span>${signedCombat && belowCombat100 ? `<span class="mwigm-subtext mwigm-roster-names">${escapeHtml(belowCombatLabel)}</span>` : ""}</td>
                    <td><span class="mwigm-chip ${previousWeekClass}">${previousWeekLabel}</span>${recentLine}</td>
                </tr>
            `;
        }).join("");
        return `${overview}<table class="mwigm-table mwigm-members-table"><thead><tr><th style="width:25%">Member</th><th>Total</th><th>Guild XP</th><th>Weekly XP</th><th>Current trials</th><th>Previous weeks</th></tr></thead><tbody>${rows || emptyTableRow(6)}</tbody></table>`;
    }

    function renderMemberTrialChoice(choice, rank, className) {
        const difference = choice.medianDifference >= 0 ? `+${formatCompactDecimal(choice.medianDifference)}` : formatCompactDecimal(choice.medianDifference);
        const title = `${choice.trialName}: level ${formatCompactDecimal(choice.level)}, ${difference} vs guild median ${formatCompactDecimal(choice.guildMedian)}. Individual fit; guild roster and availability are not modeled.`;
        return `<span class="mwigm-chip ${className}" title="${escapeHtml(title)}">${rank} ${escapeHtml(choice.trialName)}</span>`;
    }

    function renderGuildLevel() {
        const history = state.guildStore ? state.guildStore.guildExperienceHistory : [];
        const rate = Core.estimateGuildExperienceRate(history);
        const info = Core.analyzeGuildLevel(state.guild, state.levelExperienceTable, rate);
        const hasTable = Array.isArray(state.levelExperienceTable) && state.levelExperienceTable.length > 0;
        const eta = (hours) => hours === null ? (info.perHour === 0 ? "No exp gained" : "--") : hours === 0 ? "Reached" : formatHours(hours);
        const levelValue = info.level === null ? "--" : `${info.level}${info.progress === null ? "" : ` · ${formatPercent(info.progress)}`}`;
        const slotValue = info.nextSlotLevel === null ? "--" : info.expToNextSlot === null ? `Lv ${info.nextSlotLevel}` : `Lv ${info.nextSlotLevel} · ${eta(info.hoursToNextSlot)}`;
        const rateValue = info.perHour === null ? "Measuring" : formatNumber(info.perHour);
        const details = [];
        const slotIsNext = info.nextSlotLevel === info.nextLevel;
        if (info.expToNextLevel !== null) details.push(`${formatExactNumber(info.expToNextLevel)} exp to level ${info.nextLevel}${info.hoursToNextLevel ? ` (about ${formatHours(info.hoursToNextLevel)})` : ""}${slotIsNext ? `, which adds a member slot (one every ${Core.GUILD_LEVELS_PER_MEMBER_SLOT} levels)` : ""}.`);
        if (info.expToNextSlot !== null && !slotIsNext) details.push(`${formatExactNumber(info.expToNextSlot)} exp to level ${info.nextSlotLevel}, which adds a member slot (one every ${Core.GUILD_LEVELS_PER_MEMBER_SLOT} levels).`);
        if (rate) details.push(`Exp/hour is measured over the last ${formatHours(rate.spanMs / 3_600_000)} of guild updates seen by the monitor.`);
        else details.push("Exp/hour needs at least 15 minutes of guild updates. Keep the game open; the rate uses up to the last 24 hours.");
        if (!hasTable) details.push("Level thresholds need the game's client definitions. Reload the game after enabling the script.");
        return `<div class="mwigm-section-title">Guild level <span>From the game's guild data</span></div>
            <div class="mwigm-status mwigm-guild-level">
                ${metric("Guild level", levelValue)}
                ${metric("Guild exp", info.experience === null ? "--" : formatExactNumber(info.experience))}
                ${metric("Exp / hour", rateValue)}
                ${metric("Next member slot", slotValue)}
            </div>
            <div class="mwigm-notice mwigm-notice-info mwigm-guild-level-notes">${details.map(escapeHtml).join(" ")}</div>`;
    }

    function formatHours(hours) {
        if (!Number.isFinite(hours) || hours < 0) return "--";
        const totalMinutes = Math.round(hours * 60);
        const days = Math.floor(totalMinutes / 1440);
        const remainingHours = Math.floor((totalMinutes % 1440) / 60);
        const minutes = totalMinutes % 60;
        if (days) return `${days}d ${remainingHours}h`;
        if (remainingHours) return `${remainingHours}h ${minutes}m`;
        return `${Math.max(1, minutes)}m`;
    }

    function renderGuild() {
        const structures = Core.analyzeGuildStructures(state.guild, state.guildBuildingLevels, state.guildBuildingDetails, state.guildShrineDetails);
        const leaderboards = Core.getGuildLeaderboardSpots(state.guildStore ? state.guildStore.leaderboards : {});
        const currentTrials = Core.parseJsonObject(state.guild.currentTrialsData);
        const trialPoints = Object.values(Core.asObject(currentTrials.points)).map(Number).filter(Number.isFinite);
        const weeklyPoints = trialPoints.length ? trialPoints.reduce((sum, value) => sum + value, 0) : null;
        const leaderboardName = (category) => category === "guild" ? "Level" : Core.prettifyHrid(String(category).replace(/^guild_/, ""));
        const rankRows = leaderboards.map((board) => {
            const filters = String(board.filter || "").split(":").filter((value) => value && value !== "all").map(Core.prettifyHrid).join(" · ") || "All";
            return `<tr><td>${escapeHtml(leaderboardName(board.category))}</td><td><strong>#${board.guildRank}</strong></td><td>${escapeHtml(filters)}</td><td class="mwigm-muted" title="${escapeHtml(new Date(board.observedAt).toLocaleString())}">${escapeHtml(formatRelativeTime(board.observedAt))}</td></tr>`;
        }).join("");
        const query = state.query.toLocaleLowerCase();
        const structureTable = (label, entries, preserveOrder = false) => {
            let rows = entries.filter((entry) => entry.name.toLocaleLowerCase().includes(query));
            if (state.sort === "level") rows = [...rows].sort((left, right) => (right.currentLevel ?? -1) - (left.currentLevel ?? -1) || left.name.localeCompare(right.name));
            else if (state.sort === "cost") rows = [...rows].sort((left, right) => (left.nextCost ?? Infinity) - (right.nextCost ?? Infinity) || left.name.localeCompare(right.name));
            else if (!preserveOrder) rows = [...rows].sort((left, right) => left.name.localeCompare(right.name));
            const body = rows.map((entry) => {
                const costs = entry.levelCosts.length ? `<details class="mwigm-building-costs" ${state.expandedBuildingCosts.has(entry.hrid) ? "open" : ""}>
                    <summary data-action="toggle-building" data-building-hrid="${escapeHtml(entry.hrid)}">Level costs</summary>
                    <span class="mwigm-building-cost-list">${entry.levelCosts.map((level) => `Lv ${level.level}: ${formatExactNumber(level.cost)} GP`).join("<br>")}</span>
                </details>` : "";
                const next = entry.maxed ? "Maxed" : entry.nextCost === null ? "--" : `${formatExactNumber(entry.nextCost)} GP`;
                const gap = entry.maxed ? "--" : entry.shortfall === null ? "--" : entry.shortfall === 0 ? `<span class="mwigm-up">Affordable</span>` : `${formatExactNumber(entry.shortfall)} GP`;
                return `<tr><td><span class="mwigm-member-name">${escapeHtml(entry.name)}</span>${costs}</td>
                    <td>${entry.currentLevel === null ? "--" : entry.currentLevel}${entry.maxLevel === null ? "" : ` / ${entry.maxLevel}`}</td>
                    <td>${next}</td><td>${gap}</td><td>${entry.remainingCost === null ? "--" : `${formatExactNumber(entry.remainingCost)} GP`}</td></tr>`;
            }).join("");
            return `<div class="mwigm-section-title">${escapeHtml(label)} <span>${entries.length} known</span></div>
                <table class="mwigm-table mwigm-guild-table"><thead><tr><th style="width:30%">Structure</th><th>Level</th><th>Next upgrade</th><th>Points needed</th><th>To max</th></tr></thead><tbody>${body || emptyTableRow(5)}</tbody></table>`;
        };
        return `
            <div class="mwigm-status">
                ${metric("Available GP", structures.availablePoints === null ? "--" : formatNumber(structures.availablePoints))}
                ${metric("Lifetime GP", structures.lifetimePoints === null ? "--" : formatNumber(structures.lifetimePoints))}
                ${metric("This week's trials", weeklyPoints === null ? "--" : formatNumber(weeklyPoints))}
                ${metric("Observed guild ranks", leaderboards.length)}
            </div>
            ${renderGuildLevel()}
            <div class="mwigm-section-title">Guild leaderboard <span>Last observed positions</span></div>
            ${rankRows ? `<table class="mwigm-table"><thead><tr><th>Category</th><th>Rank</th><th>Filter</th><th>Seen</th></tr></thead><tbody>${rankRows}</tbody></table>` : `<div class="mwigm-notice mwigm-notice-info">Open a Guilds leaderboard category in the game to capture its rank. The monitor does not request boards automatically.</div>`}
            ${!Object.keys(state.guildBuildingDetails).length && !Object.keys(state.guildShrineDetails).length ? `<div class="mwigm-notice mwigm-notice-info">Building costs need the game's client definitions. Reload after enabling the script or open the Guild panel.</div>` : ""}
            ${structureTable("Buildings", structures.buildings, true)}
            ${structureTable("Shrines", structures.shrines, true)}
        `;
    }

    function formatTrialTime(timestamp) {
        const date = new Date(timestamp);
        const local = date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        const utc = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
        return `${local} your time (${utc})`;
    }

    function formatUntil(timestamp) {
        const remaining = Math.max(0, timestamp - Date.now());
        const hours = Math.floor(remaining / 3_600_000);
        const minutes = Math.floor((remaining % 3_600_000) / 60_000);
        if (hours >= 24) return `in ${Math.floor(hours / 24)}d ${hours % 24}h`;
        return hours ? `in ${hours}h ${minutes}m` : `in ${minutes}m`;
    }

    function renderTrialScheduleNotice(schedule) {
        if (!schedule.known) {
            return `<div class="mwigm-notice mwigm-notice-info"><strong>Trial start time not received yet.</strong> Open Guild in the game so the monitor can read the guild's scheduled start. Until then, unsigned members are listed at any time.</div>`;
        }
        const when = `<strong>${escapeHtml(formatTrialTime(schedule.startAt))}</strong>`;
        if (schedule.inProgress) {
            return `<div class="mwigm-notice mwigm-notice-info mwigm-trial-schedule">Trials began ${when}. Signup reminders reopen 24 hours before next week's start.</div>`;
        }
        const reminderLine = schedule.remindersOpen
            ? "Signup reminders are open until the start."
            : `Unsigned members and Remind buttons appear ${escapeHtml(formatUntil(schedule.reminderOpensAt))}, at ${escapeHtml(formatTrialTime(schedule.reminderOpensAt))}: 24 hours before the start, or at the guild week reset if that is later.`;
        return `<div class="mwigm-notice mwigm-notice-info mwigm-trial-schedule">Trials start ${when} · ${escapeHtml(formatUntil(schedule.startAt))}.<br><span class="mwigm-subtext">${reminderLine}</span></div>`;
    }

    function renderSkillingPlan(aggregate) {
        const analysis = currentTrialAnalysis(aggregate);
        if (!analysis.skilling.length) {
            return emptyState("Waiting for weekly trials", "Reload the game or open Guild > Trials so this week's skilling trials are available.");
        }
        const query = state.query.toLocaleLowerCase();
        const matches = (...values) => !query || values.some((value) => String(value || "").toLocaleLowerCase().includes(query));
        const flag = (entry) => {
            if (entry.signupStatus === "aligned") return `<span class="mwigm-chip mwigm-chip-good">Right spot</span>`;
            if (entry.signupStatus === "different") return `<span class="mwigm-chip mwigm-chip-warn">Wrong trial · move to ${escapeHtml(entry.recommendedTrialName)}</span>`;
            if (entry.signupStatus === "combatOnly") return `<span class="mwigm-chip mwigm-chip-warn">No skilling signup · combat only</span>`;
            if (entry.signupStatus === "unsigned") return `<span class="mwigm-chip mwigm-chip-alert">Not signed up for any trial</span>`;
            if (entry.signupStatus === "noSlot") return `<span class="mwigm-chip">No open slot</span>`;
            return `<span class="mwigm-chip">Unknown</span>`;
        };
        const rightSpot = analysis.recommendations.filter((entry) => entry.signupStatus === "aligned").length;
        const needAction = analysis.recommendations.filter((entry) => ["different", "combatOnly", "unsigned"].includes(entry.signupStatus)).length;
        const gain = analysis.plannedTotalLevel - analysis.currentTotalLevel;
        const trialRows = analysis.optimalDistribution.map((trial) => {
            const slots = Number.isFinite(trial.planCapacity) ? `${trial.assignments.length}/${trial.planCapacity}` : `${trial.assignments.length}`;
            const names = trial.assignments.map((entry) => `${entry.memberName} (${entry.recommendedLevel})`).join(", ") || "Nobody";
            return `<tr><td><span class="mwigm-member-name">${escapeHtml(trial.trialName)}</span><span class="mwigm-subtext mwigm-roster-names">${escapeHtml(names)}</span></td>
                <td title="Planned members / open slots for members with captured levels"><strong>${escapeHtml(slots)}</strong></td>
                <td><strong>${formatExactNumber(trial.targetTotalLevel)}</strong></td>
                <td>${formatExactNumber(trial.actualTotalLevel)}${trial.unknownActualCount ? `<span class="mwigm-subtext">+${trial.unknownActualCount} without profile</span>` : ""}</td></tr>`;
        }).join("");
        const memberRows = analysis.recommendations
            .filter((entry) => matches(entry.memberName, entry.currentTrialName, entry.recommendedTrialName))
            .map((entry) => `<tr data-plan-status="${escapeHtml(entry.signupStatus)}"><td><span class="mwigm-member-name">${escapeHtml(entry.memberName)}</span></td>
                <td>${flag(entry)}</td>
                <td>${escapeHtml(entry.currentTrialName)}${Number.isFinite(entry.currentLevel) ? `<span class="mwigm-subtext">Level ${entry.currentLevel}</span>` : ""}</td>
                <td><strong>${escapeHtml(entry.recommendedTrialName)}</strong>${Number.isFinite(entry.recommendedLevel) ? `<span class="mwigm-subtext">Level ${entry.recommendedLevel}${entry.bestLevel > entry.recommendedLevel ? ` · best skill ${escapeHtml(entry.bestTrialName)} ${entry.bestLevel} is full` : ""}</span>` : ""}</td></tr>`)
            .join("");
        const plannedIds = new Set(analysis.recommendations.map((entry) => String(entry.memberId)));
        const unplannable = analysis.memberComparisons.filter((entry) => !plannedIds.has(String(entry.memberId)) && matches(entry.memberName, entry.currentTrialName));
        const unsignedAnyTrial = analysis.unsignedTrials.filter((member) => matches(member.name));
        return `
            <div class="mwigm-notice mwigm-notice-info"><strong>Best skilling signups for the highest total level.</strong> Each member can join one of this week's skilling trials, and each trial has limited slots. The plan puts every member with a captured profile where the guild's total level, summed over all trials, is highest. It is solved exactly with the Hungarian assignment algorithm. When open slots are plentiful, this is simply each member's highest skill among this week's trials. It is a suggestion only; no signups are changed.</div>
            <div class="mwigm-status">
                ${metric("Planned total", formatExactNumber(analysis.plannedTotalLevel))}
                ${metric("Signed up now", formatExactNumber(analysis.currentTotalLevel))}
                ${metric("Right spot", `${rightSpot}/${analysis.recommendations.length}`)}
                ${metric("Need to act", needAction)}
            </div>
            ${unsignedAnyTrial.length ? `<div class="mwigm-notice"><strong>Not signed up for any trial (${unsignedAnyTrial.length}):</strong> ${escapeHtml(unsignedAnyTrial.map((member) => member.name).join(", "))}</div>` : ""}
            <div class="mwigm-section-title">Trials <span>${gain > 0 ? `+${formatExactNumber(gain)} levels if everyone follows the plan` : "Current signups already match the plan's total"}</span></div>
            <table class="mwigm-table mwigm-plan-table"><thead><tr><th style="width:40%">Trial and planned members</th><th>Slots</th><th>Planned total</th><th>Signed up now</th></tr></thead><tbody>${trialRows || emptyTableRow(4)}</tbody></table>
            <div class="mwigm-section-title">Members <span>Flagged members first</span></div>
            <table class="mwigm-table mwigm-plan-table"><thead><tr><th style="width:22%">Member</th><th>Flag</th><th>Signed up now</th><th>Best spot</th></tr></thead><tbody>${memberRows || emptyTableRow(4)}</tbody></table>
            ${unplannable.length ? `<div class="mwigm-section-title">Not in the plan <span>No captured levels for this week's skills</span></div>
            <table class="mwigm-table"><thead><tr><th style="width:30%">Member</th><th>Signed up now</th><th>Why</th></tr></thead><tbody>${unplannable.map((entry) => `<tr><td><span class="mwigm-member-name">${escapeHtml(entry.memberName)}</span></td><td>${escapeHtml(entry.currentTrialName)}</td><td class="mwigm-muted">${escapeHtml(entry.reason)}. Open their Profile to include them.</td></tr>`).join("")}</tbody></table>` : ""}
        `;
    }

    function renderTrials(aggregate) {
        const analysis = currentTrialAnalysis(aggregate);
        if (!analysis.hasTrialData) {
            return emptyState("Waiting for weekly trials", "Reload the game or open Guild > Trials so the current trial set is available.");
        }

        const query = state.query.toLocaleLowerCase();
        const schedule = Core.resolveTrialSchedule(state.guild, state.guildTrialScheduleHourOffset);
        const overview = `
            <div class="mwigm-status">
                ${metric("Skilling signed", `${analysis.skillingSignedCount}/${aggregate.memberCount}`)}
                ${metric("Combat signed", `${analysis.combatSignedCount}/${aggregate.memberCount}`)}
                ${metric("Any trial", `${analysis.anyTrialSignedCount}/${aggregate.memberCount}`)}
                ${schedule.remindersOpen ? metric("No trial signup", analysis.unsignedTrials.length) : metric(schedule.inProgress ? "Trials running" : "Trials start", schedule.inProgress ? "Now" : formatUntil(schedule.startAt))}
            </div>
        `;
        const unsignedNotice = schedule.remindersOpen && analysis.unsignedTrials.length
            ? `<div class="mwigm-notice"><strong>No skilling or combat signup:</strong>
                <div class="mwigm-unsigned-list">${analysis.unsignedTrials.map((member) => `<span class="mwigm-unsigned-member"><span class="mwigm-member-name">${escapeHtml(member.name)}</span><button class="mwigm-command mwigm-profile-button" type="button" data-action="remind-trial" data-member-id="${escapeHtml(member.id)}" title="Fill an empty game chat draft with a polite whisper reminder; you press Enter">Remind</button></span>`).join("")}</div>
                <span class="mwigm-subtext">Remind fills an empty game chat draft with a whisper. Review it and press Enter yourself to send.</span>
                ${state.profileDraftNotice ? `<div class="mwigm-profile-draft-notice mwigm-chat-draft-notice">${escapeHtml(state.profileDraftNotice)}</div>` : ""}</div>`
            : "";
        const skillingRows = analysis.skilling
            .filter((trial) => trial.name.toLocaleLowerCase().includes(query) || trial.signups.some((entry) => entry.memberName.toLocaleLowerCase().includes(query)))
            .map((trial) => renderTrialRow(trial, false))
            .join("");
        const combatRows = analysis.combat
            .filter((trial) => trial.name.toLocaleLowerCase().includes(query) || trial.signups.some((entry) => entry.memberName.toLocaleLowerCase().includes(query)))
            .map((trial) => renderTrialRow(trial, true))
            .join("");
        return `
            ${overview}
            ${renderTrialScheduleNotice(schedule)}
            ${unsignedNotice}
            <div class="mwigm-section-title">Actual skilling signups <span>Signup-time levels when available</span></div>
            <table class="mwigm-table"><thead><tr><th style="width:34%">Trial</th><th>Slots</th><th>Average</th><th>Range</th><th title="Level the game reports for this trial; not a signup requirement">Trial level</th></tr></thead><tbody>${skillingRows || emptyTableRow(5)}</tbody></table>
            <div class="mwigm-section-title">Combat trials <span>Role mix and combat level</span></div>
            <table class="mwigm-table"><thead><tr><th style="width:34%">Trial</th><th>Slots</th><th>Average</th><th colspan="2">Roles</th></tr></thead><tbody>${combatRows || emptyTableRow(5)}</tbody></table>
            ${renderCombatAuraCoverage(analysis)}
        `;
    }

    function renderTrialRow(trial, isCombat) {
        const memberNames = trial.signups.map((entry) => `${entry.memberName}${Number.isFinite(entry.level) ? ` (${entry.level})` : ""}`).join(", ") || "No signups";
        const range = Number.isFinite(trial.minSignupLevel) ? `${trial.minSignupLevel}-${trial.maxSignupLevel}` : "--";
        const roles = Object.entries(trial.roles).map(([role, count]) => `${Core.prettifyHrid(role)} ${count}`).join(", ") || "--";
        const remaining = Number.isFinite(trial.capacity) ? trial.capacity - trial.signupCount : null;
        const slotText = remaining === null ? "Capacity unknown" : remaining < 0 ? `${-remaining} over` : `${remaining} open`;
        const slotFill = Number.isFinite(trial.capacity) && trial.capacity > 0
            ? `<div class="mwigm-slot-track" role="progressbar" aria-label="${escapeHtml(trial.name)} signup slots" aria-valuenow="${Math.min(trial.signupCount, trial.capacity)}" aria-valuemin="0" aria-valuemax="${trial.capacity}"><div class="mwigm-slot-fill" data-near="${remaining <= 2}" style="width:${Math.min(100, trial.signupCount / trial.capacity * 100)}%"></div></div>`
            : "";
        return `
            <tr>
                <td><span class="mwigm-trial-name">${escapeHtml(trial.name)}</span><span class="mwigm-subtext mwigm-roster-names">${escapeHtml(memberNames)}</span></td>
                <td><strong>${trial.signupCount}/${Number.isFinite(trial.capacity) ? trial.capacity : "--"}</strong><span class="mwigm-subtext mwigm-roster-names">${slotText}</span>${slotFill}</td>
                <td>${Number.isFinite(trial.averageLevel) ? trial.averageLevel.toFixed(1) : "--"}</td>
                ${isCombat ? `<td colspan="2">${escapeHtml(roles)}</td>` : `<td>${range}</td><td>${trial.reportedLevel || "--"}</td>`}
            </tr>
        `;
    }

    function renderResults() {
        const history = Core.asObject(state.guildStore && state.guildStore.trialHistory);
        const query = state.query.toLocaleLowerCase();
        const weeks = Object.values(history)
            .filter((week) => Number.isFinite(Number(week && week.weekStartAt)) && Object.keys(Core.asObject(week && week.results)).length)
            .sort((left, right) => Number(right.weekStartAt) - Number(left.weekStartAt));
        if (weeks.length) {
            const latestKey = `${guildKey()}:${Number(weeks[0].weekStartAt)}`;
            if (!state.seenLatestResultWeeks.has(latestKey)) {
                state.expandedResultWeeks.add(latestKey);
                state.seenLatestResultWeeks.add(latestKey);
            }
        }
        const sections = weeks
            .map((week) => {
                const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Number(week.weekStartAt)));
                const totalPoints = Core.getWeeklyTrialPointsTotal(week.results);
                const matchingResults = Object.entries(Core.asObject(week.results)).filter(([hrid]) => {
                    const name = Core.getTrialName(hrid, state.guildTrialDetails, state.skillDetails);
                    return name.toLocaleLowerCase().includes(query) || date.toLocaleLowerCase().includes(query);
                });
                if (!matchingResults.length) return "";
                const rows = matchingResults.map(([hrid, result]) => {
                    const name = Core.getTrialName(hrid, state.guildTrialDetails, state.skillDetails);
                    const tier = Number(result.highestTier);
                    const level = Number.isFinite(tier) && tier > 0 ? `Lv ${100 + 10 * (tier - 1)}` : "--";
                    const status = result.done ? "Completed" : result.status ? Core.prettifyHrid(result.status) : "Not observed";
                    const observedPoints = Core.getTrialResultPoints(result);
                    const points = observedPoints === null ? "--" : formatExactNumber(observedPoints);
                    return `<tr>
                        <td><span class="mwigm-trial-name">${escapeHtml(name)}</span><span class="mwigm-subtext mwigm-roster-names">${escapeHtml(result.kind || "")}</span></td>
                        <td>${escapeHtml(status)}</td>
                        <td>${level}</td>
                        <td>${points}</td>
                        <td class="mwigm-muted">${result.observedAt ? escapeHtml(new Date(Number(result.observedAt)).toLocaleString()) : "--"}</td>
                    </tr>`;
                }).join("");
                const weekKey = `${guildKey()}:${Number(week.weekStartAt)}`;
                const open = query || state.expandedResultWeeks.has(weekKey) ? " open" : "";
                return `<details class="mwigm-result-week"${open}>
                    <summary data-action="toggle-result-week" data-week-key="${escapeHtml(weekKey)}">Week of ${escapeHtml(date)}<span class="mwigm-result-summary-meta">Total points: ${totalPoints === null ? "--" : formatExactNumber(totalPoints)} · ${matchingResults.length} trial${matchingResults.length === 1 ? "" : "s"} · UTC week start</span></summary>
                    <table class="mwigm-table"><thead><tr><th>Trial</th><th>Status</th><th>Highest cleared</th><th>Points</th><th>Last seen</th></tr></thead><tbody>${rows}</tbody></table>
                </details>`;
            }).filter(Boolean);
        return `<div class="mwigm-notice mwigm-notice-info">Results are saved only when this browser observes the game's trial state. Unobserved past weeks cannot be filled in retroactively.</div>${sections.join("") || emptyState("No observed trial results", "Open Guild > Trials while the game is active. Results will appear here as this browser sees them.")}`;
    }

    function renderCombatAuraCoverage(analysis) {
        const rows = analysis.combat.map((trial) => {
            const cells = trial.auraCoverage.map((aura) => {
                const names = aura.members.map((member) => member.memberName).join(", ");
                const className = aura.status === "covered" ? "mwigm-up" : aura.status === "duplicate" ? "mwigm-aura-duplicate" : "mwigm-aura-missing";
                const label = aura.status === "missing" ? "Missing" : names;
                return `<td class="${className}" title="${escapeHtml(aura.name)}: ${escapeHtml(label)}">${escapeHtml(label)}</td>`;
            }).join("");
            return `<tr><td><span class="mwigm-trial-name">${escapeHtml(trial.name)}</span><br><span class="mwigm-subtext">${trial.auraCoveredCount}/5 exact coverage</span></td>${cells}</tr>`;
        }).join("");
        const headers = Core.AURA_DEFINITIONS.map((aura) => `<th>${escapeHtml(aura.name.replace(" Aura", ""))}</th>`).join("");
        const utilityRows = analysis.combat.map((trial) => {
            const cells = trial.utilityAssignments.map((ability) => {
                const names = ability.members.map((member) => member.memberName).join(", ");
                return `<td><strong>${ability.count}</strong><span class="mwigm-subtext mwigm-roster-names">${escapeHtml(names || "None assigned")}</span></td>`;
            }).join("");
            return `<tr><td><span class="mwigm-trial-name">${escapeHtml(trial.name)}</span></td>${cells}</tr>`;
        }).join("");
        const utilityHeaders = Core.UTILITY_DEFINITIONS.map((ability) => `<th>${escapeHtml(ability.name)}</th>`).join("");
        return `
            <div class="mwigm-section-title">Combat aura coverage <span>Exactly one of each desired aura</span></div>
            <table class="mwigm-table mwigm-aura-coverage"><thead><tr><th style="width:22%">Trial</th>${headers}</tr></thead><tbody>${rows}</tbody></table>
            <div class="mwigm-section-title">Combat utility assignments</div>
            <table class="mwigm-table mwigm-utility-coverage"><thead><tr><th>Trial</th>${utilityHeaders}</tr></thead><tbody>${utilityRows}</tbody></table>
        `;
    }

    function renderAuras(aggregate) {
        const analysis = currentTrialAnalysis(aggregate);
        const assignments = state.guildStore ? state.guildStore.auraAssignments : {};
        const minimumCombatLevel = state.guildStore ? state.guildStore.auraMinCombatLevel : 100;
        const eligibleMembers = aggregate.members.filter((member) => {
            const combatLevel = Core.getProfileSkillLevel(member, "/skills/combat");
            return Number.isFinite(combatLevel) && combatLevel >= minimumCombatLevel;
        });
        const query = state.query.toLocaleLowerCase();
        const effectiveAssignment = (member) => Core.getEffectiveAuraAssignment(assignments, member);
        const countsFor = (definitions) => definitions.map((ability) => ({
            ...ability,
            count: eligibleMembers.filter((member) => effectiveAssignment(member) === ability.hrid).length,
        }));
        const auraCounts = countsFor(Core.AURA_DEFINITIONS);
        const utilityCounts = countsFor(Core.UTILITY_DEFINITIONS);
        let members = eligibleMembers.filter((member) => {
            const ability = Core.getSpecialAbilityDefinition(effectiveAssignment(member));
            return member.name.toLocaleLowerCase().includes(query) || (ability && ability.name.toLocaleLowerCase().includes(query));
        });
        if (state.sort === "aura") {
            members = [...members].sort((left, right) => {
                const leftAbility = Core.getSpecialAbilityDefinition(effectiveAssignment(left));
                const rightAbility = Core.getSpecialAbilityDefinition(effectiveAssignment(right));
                return (leftAbility ? leftAbility.name : "Zzz").localeCompare(rightAbility ? rightAbility.name : "Zzz") || left.name.localeCompare(right.name);
            });
        } else if (state.sort === "unsigned") {
            const weekStart = Core.resolveGuildWeekStart(state.guild);
            members = [...members].sort((left, right) => Number(Core.isCurrentSignup(left, weekStart) && Boolean(left.signedUpCombatTrialHrid)) - Number(Core.isCurrentSignup(right, weekStart) && Boolean(right.signedUpCombatTrialHrid)) || left.name.localeCompare(right.name));
        } else {
            members = [...members].sort((left, right) => left.name.localeCompare(right.name));
        }

        const summary = `
            <div class="mwigm-section-title">Auras</div>
            <div class="mwigm-aura-grid">${auraCounts.map((ability) => `<div class="mwigm-aura-summary"><strong>${ability.count}</strong><span>${escapeHtml(ability.name)}</span></div>`).join("")}</div>
            <div class="mwigm-section-title">Utility abilities</div>
            <div class="mwigm-utility-grid">${utilityCounts.map((ability) => `<div class="mwigm-aura-summary"><strong>${ability.count}</strong><span>${escapeHtml(ability.name)}</span></div>`).join("")}</div>
        `;
        const options = (selected, automaticName) => [
            `<option value="__auto__"${selected === "__auto__" ? " selected" : ""}>Auto: ${escapeHtml(automaticName)}</option>`,
            `<option value=""${selected === "" ? " selected" : ""}>No special assigned</option>`,
            `<optgroup label="Auras">${Core.AURA_DEFINITIONS.map((ability) => `<option value="${escapeHtml(ability.hrid)}"${ability.hrid === selected ? " selected" : ""}>${escapeHtml(ability.name)}</option>`).join("")}</optgroup>`,
            `<optgroup label="Utility abilities">${Core.UTILITY_DEFINITIONS.map((ability) => `<option value="${escapeHtml(ability.hrid)}"${ability.hrid === selected ? " selected" : ""}>${escapeHtml(ability.name)}</option>`).join("")}</optgroup>`,
        ].join("");
        const rows = members.map((member) => {
            const automatic = !Object.prototype.hasOwnProperty.call(Core.asObject(assignments), String(member.id));
            const abilityHrid = effectiveAssignment(member);
            const ability = Core.getSpecialAbilityDefinition(abilityHrid);
            const automaticAbility = Core.getSpecialAbilityDefinition(Core.getEffectiveAuraAssignment({}, member));
            const combatLevel = Core.getProfileSkillLevel(member, "/skills/combat");
            const scalingSkill = ability?.scalingSkillHrid && member.profile ? member.profile.skills.find((skill) => skill.skillHrid === ability.scalingSkillHrid) : null;
            const trial = analysis.combat.find((entry) => entry.signups.some((signup) => signup.memberId === member.id));
            const tracking = analysis.auraTracking.find((entry) => entry.memberId === member.id);
            const statusClass = !tracking || tracking.status === "unknown" ? "" : tracking.status === "unsigned" || tracking.status === "duplicate" ? "mwigm-chip-warn" : "mwigm-chip-good";
            const statusText = !ability ? "Unassigned" : !trial ? "Not signed" : ability.kind === "utility" ? "Assigned" : tracking?.status === "duplicate" ? "Duplicate" : "Covered";
            return `
                <tr>
                    <td><span class="mwigm-member-name">${escapeHtml(member.name)}</span><br><span class="mwigm-subtext">${escapeHtml(Core.prettifyHrid(member.role))} · ${trial ? escapeHtml(trial.name) : "Not signed"}</span></td>
                    <td><select class="mwigm-aura-select" data-aura-member-id="${escapeHtml(member.id)}" aria-label="Desired special ability for ${escapeHtml(member.name)}">${options(automatic ? "__auto__" : abilityHrid, automaticAbility?.name || "combat level unknown")}</select></td>
                    <td>${ability?.scalingSkillHrid ? `${escapeHtml(Core.getSkillName(ability.scalingSkillHrid, state.skillDetails))} ${scalingSkill ? scalingSkill.level : "--"}` : `Combat ${combatLevel ?? "--"}`}</td>
                    <td>${trial ? escapeHtml(trial.name) : "Not signed"}</td>
                    <td><span class="mwigm-chip ${statusClass}">${statusText}</span></td>
                </tr>
            `;
        }).join("");

        return `
            <div class="mwigm-aura-filter">
                <label for="${SCRIPT_ID}-aura-min-combat">Minimum Combat level</label>
                <input id="${SCRIPT_ID}-aura-min-combat" data-control="aura-min-combat" type="number" min="0" step="1" value="${minimumCombatLevel}" aria-label="Minimum Combat level to show in Auras">
                <span>${eligibleMembers.length} of ${aggregate.memberCount} members meet the minimum with a captured Combat level</span>
            </div>
            ${summary}
            <div class="mwigm-notice mwigm-notice-info">Automatic: Insanity at captured Combat level 110+, Revive below 110. Missing Combat level stays unassigned. Manual selections override the default; these are planning labels, not verified loadouts.</div>
            <table class="mwigm-table mwigm-aura-table"><thead><tr><th style="width:24%">Member</th><th style="width:25%">Desired special</th><th>Skill level</th><th>Combat trial</th><th>Status</th></tr></thead><tbody>${rows || `<tr><td class="mwigm-no-results" colspan="5">${query ? "No matching members" : "No members meet the minimum Combat level"}</td></tr>`}</tbody></table>
        `;
    }

    function renderShrines() {
        const economy = currentGuildEconomy();
        const query = state.query.toLocaleLowerCase();
        const marketLabel = state.marketLoading ? "Refreshing" : state.marketTimestamp ? formatRelativeTime(state.marketTimestamp) : "Unavailable";
        const overview = `
            <div class="mwigm-status">
                ${metric("Market updated", marketLabel)}
                ${metric("Credit types", economy.credits.length)}
                ${metric("Guild token value", Number.isFinite(economy.guildTokenValue) ? formatCoins(economy.guildTokenValue) : "--")}
                ${metric("Shrine levels priced", `${economy.pricedLevelCount}/${economy.levelCount}`)}
            </div>
        `;
        const missingDefinitions = [
            !economy.credits.length ? "guild-credit conversion rules" : "",
            !economy.shrines.length ? "shrine buff costs" : "",
        ].filter(Boolean);
        const definitionNotice = missingDefinitions.length
            ? `<div class="mwigm-notice"><strong>Game economy definitions missing:</strong> ${escapeHtml(missingDefinitions.join(" and "))}. Reload the game after enabling the script, then open Guild Shop. Refresh prices also retries the game's cached definitions, but the market feed alone does not contain conversion or shrine costs.</div>`
            : "";
        const checkedNotice = state.marketFetchedAt
            ? `<div class="mwigm-notice mwigm-notice-info">Official market prices last checked ${escapeHtml(formatRelativeTime(state.marketFetchedAt))}.</div>`
            : "";
        const errorNotice = state.marketError ? `<div class="mwigm-notice"><strong>Market update failed:</strong> ${escapeHtml(state.marketError)} Cached prices remain in use when available.</div>` : "";
        const sourceNotice = `<div class="mwigm-notice mwigm-notice-info">Conversion rankings use the official market feed. Current asks are preferred; rows marked Fair or Bid are estimates because no ask was available. Rankings do not model order-book depth. Guild-token value uses its most valuable credit conversion, so shrine totals represent opportunity cost rather than a direct token purchase price.</div>`;
        const selectedIconItemHrid = state.guildStore ? state.guildStore.iconTargetItemHrid : "";
        const seenIconItems = new Set();
        const iconChoices = economy.credits.map((credit) => {
            const options = [...credit.options].sort((left, right) => left.itemName.localeCompare(right.itemName))
                .filter((option) => {
                    if (seenIconItems.has(option.itemHrid)) return false;
                    seenIconItems.add(option.itemHrid);
                    return true;
                })
                .map((option) => `<option value="${escapeHtml(option.itemHrid)}"${option.itemHrid === selectedIconItemHrid ? " selected" : ""}>${escapeHtml(option.itemName)}</option>`).join("");
            return options ? `<optgroup label="${escapeHtml(credit.creditName)}">${options}</optgroup>` : "";
        }).join("");
        const missingIconChoice = selectedIconItemHrid && !economy.iconTarget
            ? `<option value="${escapeHtml(selectedIconItemHrid)}" selected>Saved item unavailable</option>` : "";
        const iconTarget = economy.iconTarget;
        const iconComparison = iconTarget && Number.isFinite(iconTarget.extraCoinsPerCredit)
            ? iconTarget.extraCoinsPerCredit === 0
                ? `<span class="mwigm-up">Optimal</span>`
                : `+${formatCoins(iconTarget.extraCoinsPerCredit)} coins/credit<span class="mwigm-subtext">+${iconTarget.extraPercent.toFixed(1)}% vs ${escapeHtml(iconTarget.bestOption.itemName)}</span>`
            : "Price unavailable";
        const iconSummary = iconTarget ? `<div class="mwigm-icon-target-summary">
            <div class="mwigm-icon-target-field"><span>Item</span><strong>${escapeHtml(iconTarget.option.itemName)}</strong></div>
            <div class="mwigm-icon-target-field"><span>Guild credit</span><strong>${escapeHtml(iconTarget.creditName)}</strong></div>
            <div class="mwigm-icon-target-field"><span>Conversion</span><strong>${formatExactNumber(iconTarget.option.itemCount)} items → ${formatExactNumber(iconTarget.option.creditCount)} credits</strong></div>
            <div class="mwigm-icon-target-field"><span>Price per item</span><div class="mwigm-icon-target-value">${iconTarget.option.available ? `${formatCoins(iconTarget.option.unitPrice)}<span class="mwigm-price-source">${escapeHtml(iconTarget.option.source)}</span>` : "--"}</div></div>
            <div class="mwigm-icon-target-field"><span>Coins per credit</span><strong>${iconTarget.option.available ? formatCoins(iconTarget.option.costPerCredit) : "--"}</strong></div>
            <div class="mwigm-icon-target-field"><span>Vs best priced</span><div class="mwigm-icon-target-value">${iconComparison}</div></div>
        </div>` : `<div class="mwigm-icon-target-empty">${selectedIconItemHrid ? "Selected item unavailable in current game definitions" : "Select an icon goal item"}</div>`;
        const creditRows = economy.credits.filter((credit) =>
            credit.creditName.toLocaleLowerCase().includes(query) || credit.options.some((option) => option.itemName.toLocaleLowerCase().includes(query)),
        ).map((credit) => {
            const best = credit.bestOption;
            const alternatives = credit.options.filter((option) => option.available).slice(1, 4);
            return `
                <tr>
                    <td><span class="mwigm-trial-name">${escapeHtml(credit.creditName)}</span><br><span class="mwigm-subtext">${credit.options.length} conversion option${credit.options.length === 1 ? "" : "s"}</span></td>
                    <td>${best ? `<span class="mwigm-price-best">${escapeHtml(best.itemName)}</span>` : "No priced item"}</td>
                    <td>${best ? `${formatExactNumber(best.itemCount)} items → ${formatExactNumber(best.creditCount)} credits` : "--"}</td>
                    <td>${best ? `${formatCoins(best.unitPrice)}<br><span class="mwigm-price-source">${escapeHtml(best.source)}</span>` : "--"}</td>
                    <td>${best ? formatCoins(best.costPerCredit) : "--"}</td>
                    <td>${alternatives.length ? alternatives.map((option) => `${escapeHtml(option.itemName)} ${formatCoins(option.costPerCredit)}`).join("<br>") : "--"}</td>
                </tr>
            `;
        }).join("");
        const shrineSections = economy.shrineGroups.map((group) => {
            const groupMatches = group.name.toLocaleLowerCase().includes(query);
            const buffs = group.buffs.map((buff) => {
                const buffMatches = groupMatches || buff.name.toLocaleLowerCase().includes(query) ||
                    (buff.isCombat ? "combat" : "skilling").includes(query);
                const levels = buff.levels.filter((level) => {
                    const ingredients = [level.guildTokenCost ? "guild token" : "", ...level.creditCosts.map((entry) => entry.itemName)].join(" ").toLocaleLowerCase();
                    return buffMatches || ingredients.includes(query);
                });
                return { ...buff, levels };
            }).filter((buff) => buff.levels.length);
            if (!buffs.length) return "";
            const visibleLevels = buffs.flatMap((buff) => buff.levels);
            const pricedLevels = visibleLevels.filter((level) => Number.isFinite(level.incrementalCost)).length;
            const buffSummary = group.buffs.map((buff) => `${buff.isCombat ? "Combat" : "Skilling"} Lv ${buff.currentLevel}`).join(" · ");
            const rows = buffs.flatMap((buff) => buff.levels.map((level) => {
                const ingredients = [
                    level.guildTokenCost ? `${formatExactNumber(level.guildTokenCost)} Guild Token` : "",
                    ...level.creditCosts.map((entry) => `${formatExactNumber(entry.count)} ${entry.itemName}`),
                ].filter(Boolean).join(" + ") || "No currency cost";
                return `
                    <tr>
                        <td><span class="mwigm-trial-name">${buff.isCombat ? "Combat" : "Skilling"}</span><br><span class="mwigm-subtext">${escapeHtml(buff.name)} · current Lv ${buff.currentLevel}</span></td>
                        <td>Level ${level.level}${level.purchased ? ` <span class="mwigm-chip mwigm-chip-good">Purchased</span>` : ""}</td>
                        <td title="${escapeHtml(ingredients)}">${escapeHtml(ingredients)}</td>
                        <td>${Number.isFinite(level.incrementalCost) ? formatCoins(level.incrementalCost) : "--"}</td>
                        <td>${Number.isFinite(level.cumulativeCost) ? formatCoins(level.cumulativeCost) : "--"}</td>
                    </tr>
                `;
            })).join("");
            const open = query || state.expandedShrines.has(group.shrineTypeHrid) ? " open" : "";
            return `
                <details class="mwigm-shrine-group"${open}>
                    <summary data-action="toggle-shrine" data-shrine-group="${escapeHtml(group.shrineTypeHrid)}">${escapeHtml(group.name)}<span class="mwigm-shrine-summary-meta">${escapeHtml(buffSummary)} · ${pricedLevels}/${visibleLevels.length} levels priced</span></summary>
                    <div class="mwigm-shrine-table-scroll"><table class="mwigm-table mwigm-shrine-table"><thead><tr><th style="width:22%">Buff</th><th>Level</th><th style="width:30%">Currency cost</th><th>Incremental coins</th><th>Cumulative coins</th></tr></thead><tbody>${rows}</tbody></table></div>
                </details>
            `;
        }).join("");

        return `
            ${overview}
            ${definitionNotice}
            ${errorNotice}
            <div class="mwigm-section-title">Guild icon contribution <span>Selected item for this guild</span></div>
            <div class="mwigm-icon-target-control"><label for="mwigm-icon-target">Icon goal</label><select class="mwigm-select" id="mwigm-icon-target" data-control="icon-target" ${iconChoices ? "" : "disabled"}><option value=""${selectedIconItemHrid ? "" : " selected"}>Select item</option>${missingIconChoice}${iconChoices}</select></div>
            ${iconSummary}
            <div class="mwigm-section-title">Optimal credit conversions <span>Lowest estimated coins per guild credit</span></div>
            <table class="mwigm-table mwigm-economy-table"><thead><tr><th style="width:19%">Guild credit</th><th>Best item</th><th>Exchange</th><th>Price per item</th><th>Coins per credit</th><th>Next options</th></tr></thead><tbody>${creditRows || emptyTableRow(6)}</tbody></table>
            ${checkedNotice}
            ${sourceNotice}
            <div class="mwigm-section-title">Shrine level estimates <span>Incremental and cumulative opportunity cost</span></div>
            ${shrineSections || (economy.shrineGroups.length
                ? emptyState("No matching shrine levels", "Try another shrine or credit name.")
                : emptyState("Shrine levels unavailable", "Game shrine definitions have not been captured yet."))}
        `;
    }

    function renderMissing(aggregate) {
        const query = state.query.toLocaleLowerCase();
        const needsProfile = (member) => !member.profile?.skills?.length;
        const members = aggregate.members.filter((member) => member.name.toLocaleLowerCase().includes(query));
        if (!members.length) return emptyState("No matching members", "Try another member name.");
        members.sort((left, right) => {
            if (state.sort === "freshness") {
                const needed = Number(needsProfile(right)) - Number(needsProfile(left));
                if (needed) return needed;
                const leftViewed = Core.toTimestamp(left.profile?.capturedAt) ?? 0;
                const rightViewed = Core.toTimestamp(right.profile?.capturedAt) ?? 0;
                if (leftViewed !== rightViewed) return leftViewed - rightViewed;
            }
            return left.name.localeCompare(right.name);
        });
        const rows = members.map((member) => {
            const viewedAt = Core.toTimestamp(member.profile?.capturedAt);
            const lastViewed = !member.profile ? "Not captured" : viewedAt === null ? "Unknown" : formatRelativeTime(viewedAt);
            const viewedDate = viewedAt === null ? "" : `<span class="mwigm-subtext mwigm-roster-names">${escapeHtml(new Date(viewedAt).toLocaleString())}</span>`;
            const needed = needsProfile(member);
            return `<tr>
                <td><span class="mwigm-missing-member-heading"><span class="mwigm-member-name">${escapeHtml(member.name)}</span><button class="mwigm-command mwigm-profile-button" type="button" data-action="get-profile" data-member-id="${escapeHtml(member.id)}" title="Fill an empty game chat draft with the profile command; you press Enter">Get profile</button></span><span class="mwigm-subtext mwigm-roster-names">${escapeHtml(Core.prettifyHrid(member.role))}</span></td>
                <td>${escapeHtml(lastViewed)}${viewedDate}</td>
                <td><span class="mwigm-chip ${needed ? "mwigm-chip-warn" : "mwigm-chip-good"}">${needed ? "Needed" : "Captured"}</span></td>
            </tr>`;
        }).join("");
        const neededCount = aggregate.memberCount - aggregate.coveredCount;
        return `
            <div class="mwigm-status">${metric("Needs profile", neededCount)}${metric("Captured", `${aggregate.coveredCount}/${aggregate.memberCount}`)}</div>
            ${state.profileDraftNotice ? `<div class="mwigm-notice mwigm-profile-draft-notice">${escapeHtml(state.profileDraftNotice)}</div>` : ""}
            ${neededCount ? `<div class="mwigm-notice mwigm-notice-info">Get profile fills an empty game chat draft. Press Enter yourself to open the profile. Last viewed records when this browser captured each profile.</div>` : ""}
            <table class="mwigm-table"><thead><tr><th style="width:45%">Member</th><th>Last viewed</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
        `;
    }

    function findGameChatInput() {
        const panel = document.querySelector('[class*="GamePage_chatPanel"]');
        if (!panel) return null;
        const inputs = Array.from(panel.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]'))
            .filter((input) => !input.closest(`#${SCRIPT_ID}-panel`) && !input.disabled && !input.readOnly
                && input.getClientRects().length && (!input.checkVisibility || input.checkVisibility({ checkVisibilityCSS: true })));
        return inputs.length === 1 ? inputs[0] : null;
    }

    function prepareProfileDraft(memberId) {
        prepareChatDraft(memberId, "Get profile", "profile chat command",
            (name) => (!name || /[\r\n]/.test(name) ? null : `/profile ${name}`));
    }

    function prepareTrialReminderDraft(memberId) {
        // Only Remind may replace the game's leftover "/w Name" prefix, so reminders can go out back to back.
        prepareChatDraft(memberId, "Remind", "whisper", Core.buildTrialReminderWhisper, { replaceWhisperPrefix: true });
    }

    function prepareChatDraft(memberId, buttonLabel, commandLabel, buildCommand, options = {}) {
        const member = currentAggregate().members.find((entry) => String(entry.id) === String(memberId));
        if (!member) return;
        const command = buildCommand(member.name);
        const error = command ? fillGameChatDraft(command, buttonLabel, options) : `This member's name cannot be used in a ${commandLabel}.`;
        if (error) {
            state.profileDraftNotice = error;
            render();
            return;
        }
        state.profileDraftNotice = "";
        document.querySelector(`#${SCRIPT_ID}-panel .mwigm-profile-draft-notice`)?.remove();
        findGameChatInput()?.focus();
    }

    // Puts `text` into the visible game chat box without sending it, if the box is empty. With
    // replaceWhisperPrefix (Remind only), the game's leftover "/w Name" prefix also counts as empty.
    // Returns an error message or "".
    function fillGameChatDraft(text, buttonLabel, { replaceWhisperPrefix = false } = {}) {
        const input = findGameChatInput();
        if (!input) return `Could not find one visible game chat box. Open chat, then try ${buttonLabel} again.`;
        const draft = input.isContentEditable ? input.textContent : input.value;
        if (draft && !(replaceWhisperPrefix && Core.isReplaceableChatDraft(draft))) return `Chat already has a draft. Send or clear it first; ${buttonLabel} will not overwrite it.`;
        if (input.isContentEditable) {
            input.textContent = text;
        } else {
            const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value");
            if (descriptor?.set) descriptor.set.call(input, text);
            else input.value = text;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        if ((input.isContentEditable ? input.textContent : input.value) !== text) {
            return "The game chat did not accept the draft. Please enter the message manually.";
        }
        return "";
    }

    function prepareRecruitDraft() {
        const error = fillGameChatDraft(Core.buildRecruitMessage(), "Recruit message");
        state.recruitNotice = error
            ? { kind: "warn", text: error }
            : { kind: "info", text: "Recruit message is in the chat box. Switch chat to the Recruit channel, review or edit it, then press Enter yourself to send." };
        render();
        if (!error) findGameChatInput()?.focus();
    }

    function renderRecruitNotice() {
        if (!state.recruitNotice) return "";
        const kindClass = state.recruitNotice.kind === "info" ? " mwigm-notice-info" : "";
        return `<div class="mwigm-notice${kindClass} mwigm-recruit-notice"><span>${escapeHtml(state.recruitNotice.text)}</span><button class="mwigm-command mwigm-profile-button" type="button" data-action="dismiss-recruit-notice">Dismiss</button></div>`;
    }

    function coverageNotice(aggregate) {
        if (aggregate.coveredCount === aggregate.memberCount) return "";
        return `<div class="mwigm-notice mwigm-notice-info">Statistics currently use ${aggregate.coveredCount} of ${aggregate.memberCount} members. Open the Missing profiles tab for the remaining names.</div>`;
    }

    function emptyState(title, detail) {
        return `<div class="mwigm-empty"><strong>${escapeHtml(title)}</strong>${escapeHtml(detail)}</div>`;
    }

    function emptyTableRow(columns) {
        return `<tr><td class="mwigm-no-results" colspan="${columns}">No matching data</td></tr>`;
    }

    function sortSkills(skills) {
        const copy = [...skills];
        if (state.sort === "game") return copy.sort(Core.compareSkillsByDisplayOrder);
        if (state.sort === "average") return copy.sort((a, b) => b.average - a.average || a.name.localeCompare(b.name));
        if (state.sort === "median") return copy.sort((a, b) => (b.median ?? -1) - (a.median ?? -1) || a.name.localeCompare(b.name));
        if (state.sort === "max") return copy.sort((a, b) => b.maxLevel - a.maxLevel || a.name.localeCompare(b.name));
        if (state.sort === "min") return copy.sort((a, b) => a.minLevel - b.minLevel || a.name.localeCompare(b.name));
        return copy.sort((a, b) => {
            if (a.skillHrid === Core.TOTAL_LEVEL_HRID) return -1;
            if (b.skillHrid === Core.TOTAL_LEVEL_HRID) return 1;
            return a.name.localeCompare(b.name);
        });
    }

    function sortMembers(members, trackingById = new Map()) {
        const copy = [...members];
        if (state.sort === "total") {
            return copy.sort((a, b) => getTotalLevel(b) - getTotalLevel(a) || a.name.localeCompare(b.name));
        }
        if (state.sort === "offline") {
            return copy.sort((a, b) => {
                const left = trackingById.get(String(a.id));
                const right = trackingById.get(String(b.id));
                return (right && right.offlineDurationMs !== null ? right.offlineDurationMs : -1) -
                    (left && left.offlineDurationMs !== null ? left.offlineDurationMs : -1) || a.name.localeCompare(b.name);
            });
        }
        if (state.sort === "missedRecent") {
            const missedOf = (member) => {
                const entry = trackingById.get(String(member.id));
                return entry && entry.recentTrials ? entry.recentTrials.missed : -1;
            };
            return [...members].sort((a, b) => missedOf(b) - missedOf(a) || a.name.localeCompare(b.name));
        }
        if (state.sort === "missed") {
            const rank = { missed: 0, participated: 1, unknown: 2 };
            return copy.sort((a, b) => {
                const left = trackingById.get(String(a.id));
                const right = trackingById.get(String(b.id));
                return (rank[left ? left.previousWeekStatus : "unknown"] ?? 2) -
                    (rank[right ? right.previousWeekStatus : "unknown"] ?? 2) || a.name.localeCompare(b.name);
            });
        }
        if (state.sort === "freshness") {
            return copy.sort((a, b) => (a.profile ? a.profile.capturedAt : 0) - (b.profile ? b.profile.capturedAt : 0));
        }
        return copy.sort((a, b) => a.name.localeCompare(b.name));
    }

    function getTotalLevel(member) {
        if (!member.profile) return -1;
        const total = member.profile.skills.find((skill) => skill.skillHrid === Core.TOTAL_LEVEL_HRID);
        return total ? total.level : -1;
    }

    function handlePanelClick(event) {
        const control = event.target.closest("[data-action], [data-tab]");
        if (!control) return;

        if (control.dataset.tab) {
            state.activeTab = control.dataset.tab;
            state.query = "";
            state.profileDraftNotice = "";
            state.recruitNotice = null;
            state.sort = state.activeTab === "missing" ? "freshness" : state.activeTab === "skills" ? "game" : "name";
            if (state.activeTab === "shrines") {
                hydrateEconomyDefinitions();
                void refreshMarketData();
            }
            if (state.activeTab === "guild") hydrateEconomyDefinitions();
            render();
            const content = document.querySelector(`#${SCRIPT_ID}-panel .mwigm-content`);
            if (content) content.scrollTop = 0;
            return;
        }

        switch (control.dataset.action) {
            case "recruit-message":
                prepareRecruitDraft();
                break;
            case "dismiss-recruit-notice":
                state.recruitNotice = null;
                render();
                break;
            case "get-profile":
                prepareProfileDraft(control.dataset.memberId);
                break;
            case "remind-trial":
                prepareTrialReminderDraft(control.dataset.memberId);
                break;
            case "close":
                state.isOpen = false;
                render();
                break;
            case "snapshot":
                saveSnapshot();
                break;
            case "export":
                exportCsv();
                break;
            case "refresh-market":
                hydrateEconomyDefinitions();
                void refreshMarketData(true);
                break;
            case "toggle-shrine": {
                const group = control.dataset.shrineGroup;
                if (control.parentElement.open) state.expandedShrines.delete(group);
                else state.expandedShrines.add(group);
                break;
            }
            case "toggle-result-week": {
                const weekKey = control.dataset.weekKey;
                if (control.parentElement.open) state.expandedResultWeeks.delete(weekKey);
                else state.expandedResultWeeks.add(weekKey);
                break;
            }
            case "toggle-building": {
                const hrid = control.dataset.buildingHrid;
                if (control.parentElement.open) state.expandedBuildingCosts.delete(hrid);
                else state.expandedBuildingCosts.add(hrid);
                break;
            }
        }
    }

    function handlePanelInput(event) {
        if (event.target.dataset.control === "aura-min-combat") {
            if (event.type === "change") {
                setAuraMinCombatLevel(event.target.value);
                render();
            }
            return;
        }
        if (event.target.dataset.auraMemberId) {
            setAuraAssignment(event.target.dataset.auraMemberId, event.target.value);
            render();
            return;
        }
        if (event.target.dataset.control === "icon-target") {
            setIconTargetItem(event.target.value);
            render();
            return;
        }
        if (event.target.dataset.control === "query") {
            state.query = event.target.value;
            queueRender();
        }
        if (event.target.dataset.control === "sort") {
            state.sort = event.target.value;
            render();
        }
    }

    function saveSnapshot() {
        if (!state.guild) return;
        const aggregate = currentAggregate();
        if (!aggregate.coveredCount) return;
        const { store, key } = ensureGuildStore();
        store.guilds[key].snapshots.push(Core.makeSnapshot(state.guild, aggregate, Date.now(), currentTrialAnalysis(aggregate)));
        store.guilds[key].snapshots = store.guilds[key].snapshots.slice(-60);
        writeStore(store);
        state.guildStore = store.guilds[key];
        render();
    }

    function exportCsv() {
        const aggregate = currentAggregate();
        if (!aggregate.coveredCount) return;
        const csv = Core.toCsv(
            aggregate,
            state.skillDetails,
            state.guildTrialDetails,
            state.guildStore ? state.guildStore.auraAssignments : {},
            currentMemberTracking(aggregate),
            Core.resolveGuildWeekStart(state.guild),
        );
        const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${slugify(state.guild && state.guild.name ? state.guild.name : "guild")}-skills-${new Date().toISOString().slice(0, 10)}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function queueRender() {
        if (state.renderQueued) return;
        state.renderQueued = true;
        requestAnimationFrame(() => {
            state.renderQueued = false;
            render();
        });
    }

    function withSelectedOption(options, selected) {
        return options.replace(`value="${selected}"`, `value="${selected}" selected`);
    }

    function formatPercent(value) {
        return `${Math.round((Number(value) || 0) * 100)}%`;
    }

    function formatNumber(value) {
        return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Number(value) || 0);
    }

    function formatCoins(value) {
        if (!Number.isFinite(Number(value))) return "--";
        return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 }).format(Number(value));
    }

    function formatExactNumber(value) {
        return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value) || 0);
    }

    function formatCompactDecimal(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) return "--";
        return Number.isInteger(number) ? String(number) : number.toFixed(1);
    }

    function formatDelta(value) {
        if (value === null || !Number.isFinite(value)) return "--";
        if (Math.abs(value) < 0.05) return "0.0";
        return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
    }

    function formatRelativeTime(timestamp) {
        const parsed = Core.toTimestamp(timestamp);
        if (parsed === null) return "Unknown";
        const elapsed = Math.max(0, Date.now() - parsed);
        if (elapsed < 60_000) return "Just now";
        if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
        if (elapsed < Core.DAY_MS) return `${Math.floor(elapsed / 3_600_000)}h ago`;
        return `${Math.floor(elapsed / Core.DAY_MS)}d ago`;
    }

    function formatElapsedDuration(elapsed) {
        if (elapsed < 3_600_000) return `${Math.max(1, Math.floor(elapsed / 60_000))}m`;
        if (elapsed < Core.DAY_MS) return `${Math.floor(elapsed / 3_600_000)}h`;
        const days = Math.floor(elapsed / Core.DAY_MS);
        const hours = Math.floor((elapsed % Core.DAY_MS) / 3_600_000);
        return hours ? `${days}d ${hours}h` : `${days}d`;
    }

    function slugify(value) {
        return String(value || "guild").toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "guild";
    }

    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    installWebSocketObserver();
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", createShell, { once: true });
    } else {
        createShell();
    }
}
