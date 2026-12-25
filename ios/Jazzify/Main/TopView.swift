import SwiftUI

struct TopView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.openURL) private var openURL
    @ObservedObject private var playerXpHub = PlayerLevelHub.shared
    @State private var announcements: [AnnouncementRow] = []
    @State private var dashboardNotice: DashboardNoticeRow?
    @State private var coachingBanner: CoachingDashboardBannerRow?
    @State private var showCoachingHub = false
    @State private var showCoachingInfo = false
    @State private var coachingBannerSubscribed = false
    @State private var userStats: UserStats?
    @State private var earnedBadges: [SupabaseService.UserBadgeRow] = []

    @State private var mainQuestLessonToOpen: Lesson?
    @State private var autoStartFirstQuestRequirement = false
    @State private var showSubscription = false
    @State private var subscriptionEntry: SubscriptionEntry = .default
    @State private var showCoachingLaunchSheet = false
    @State private var showBlockCompleteSheet = false
    @State private var defenseTrainingGuidance: DefenseTrainingGuidance = .none
    @State private var todayStreakUpdated = false
    @State private var pendingResumeAfterUpdateNotice = false
    @State private var softLandingNextCandidate: SoftLandingCandidate?
    @State private var showSoftLandingOffer = false
    @State private var softLandingOfferEntry: SoftLandingOfferEntry = .dashboard
    @State private var paywallEntryAtOpen: SubscriptionEntry = .default
    @State private var presentationQueue = SerialPresentationQueue<TopPendingPresentationStep>()
    @State private var didScheduleGlobalGamePrewarm = false

    private enum TopPendingPresentationStep {
        case openLesson(Lesson, autoStart: Bool)
        case presentSubscription(SubscriptionEntry)
        case presentBlockComplete
    }

    private var hasActiveTopPresentation: Bool {
        showSubscription || showSoftLandingOffer || showCoachingLaunchSheet || showBlockCompleteSheet
    }

    private var locale: AppLocale { appState.locale }
    private var profile: Profile? { appState.profile }

    var body: some View {
        NavigationStack {
            ZStack {
                Color(hex: "0f172a").ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 20) {
                        if let bannerKind = appState.paymentIssueBannerKind {
                            PaymentIssueBannerView(kind: bannerKind, locale: locale)
                        }
                        coachingBannerCard
                        dashboardNoticeCard
                        defenseGuidanceCard
                        profileCard
                        if let userId = profile?.id {
                            DiscordCommunitySectionView(locale: locale, userId: userId)
                        }
                        if !appState.isPremium {
                            Button {
                                subscriptionEntry = .dashboard
                                paywallEntryAtOpen = .dashboard
                                showSubscription = true
                            } label: {
                                membershipBanner
                            }
                        }
                        statsCard
                        announcementCard
                        achievementCard
                    }
                    .padding()
                }
            }
            .navigationTitle("Jazzify")
            .navigationBarTitleDisplayMode(.large)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .task { await loadData() }
            .onAppear { scheduleGlobalGamePrewarmIfNeeded() }
            .refreshable { await loadData() }
            .navigationDestination(isPresented: $showCoachingHub) {
                CoachingRootView()
                    .environmentObject(appState)
            }
            .navigationDestination(isPresented: $showCoachingInfo) {
                CoachingInfoView(locale: locale)
            }
            .onChange(of: locale) { _ in
                Task {
                    await fetchDashboardAnnouncements()
                    await fetchDashboardNoticeCard()
                    await fetchCoachingBannerCard()
                }
            }
            .navigationDestination(
                isPresented: Binding(
                    get: { mainQuestLessonToOpen != nil },
                    set: { if !$0 { mainQuestLessonToOpen = nil } }
                )
            ) {
                if let lesson = mainQuestLessonToOpen {
                    LessonDetailView(
                        lesson: lesson,
                        autoStartFirstRequirement: autoStartFirstQuestRequirement
                    )
                }
            }
            .onChange(of: mainQuestLessonToOpen == nil) { isNil in
                if isNil {
                    autoStartFirstQuestRequirement = false
                    Task { await loadData() }
                }
            }
            .sheet(isPresented: $showSubscription, onDismiss: {
                handleSubscriptionSheetDismiss()
                runPendingPresentation()
            }) {
                SubscriptionView(entry: subscriptionEntry)
            }
            .sheet(isPresented: $showSoftLandingOffer, onDismiss: runPendingPresentation) {
                if let candidate = softLandingNextCandidate {
                    SoftLandingOfferSheet(
                        locale: locale,
                        course: candidate.course,
                        onAccept: { handleSoftLandingOfferAccept(candidate) },
                        onDismiss: { handleSoftLandingOfferDismiss(candidate) }
                    )
                }
            }
            .sheet(isPresented: $showCoachingLaunchSheet, onDismiss: {
                CoachingLaunchModalPreferences.markShown()
                runPendingPresentation()
            }) {
                CoachingLaunchSheet(
                    locale: locale,
                    onOpen: {
                        showCoachingLaunchSheet = false
                        showCoachingHub = true
                    },
                    onLater: {
                        showCoachingLaunchSheet = false
                    }
                )
            }
            .sheet(isPresented: $showBlockCompleteSheet, onDismiss: runPendingPresentation) {
                DefenseBlockCompleteSheet(
                    locale: locale,
                    onPremium: {
                        showBlockCompleteSheet = false
                        queuePresentationAfterDismiss(.presentSubscription(.phraseDefense))
                    },
                    onTraining: {
                        showBlockCompleteSheet = false
                        appState.requestedTab = .training
                    },
                    onDismiss: {
                        showBlockCompleteSheet = false
                    }
                )
            }
            .onChange(of: appState.appUpdateNotice) { notice in
                guard notice == nil, pendingResumeAfterUpdateNotice else { return }
                pendingResumeAfterUpdateNotice = false
                showCoachingLaunchSheet = true
            }
            .onChange(of: appState.isAppUpdateCheckComplete) { complete in
                guard complete, pendingResumeAfterUpdateNotice, appState.appUpdateNotice == nil else { return }
                pendingResumeAfterUpdateNotice = false
                showCoachingLaunchSheet = true
            }
        }
    }

    // MARK: - Profile

    private var dashboardDefaultAvatar: some View {
        Image("default-avater")
            .resizable()
            .scaledToFit()
            .frame(width: 56, height: 56)
            .clipShape(Circle())
    }

    private var profileCard: some View {
        VStack(spacing: 12) {
            HStack {
                if let avatarUrl = profile?.avatarUrl,
                   let url = URL(string: avatarUrl) {
                    AsyncImage(url: url) { image in
                        image.resizable().scaledToFill()
                    } placeholder: {
                        dashboardDefaultAvatar
                    }
                    .frame(width: 56, height: 56)
                    .clipShape(Circle())
                } else {
                    dashboardDefaultAvatar
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(L10n.t("top.welcomeBack", locale: locale, namespace: "dashboard"))
                        .font(.subheadline)
                        .foregroundStyle(.gray)
                    Text(profile?.nickname ?? "Player")
                        .font(.title2.bold())
                        .foregroundStyle(.white)
                }
                Spacer()
            }

            if profile != nil {
                HStack {
                    Text(appState.displayPlanLabel)
                        .font(.caption.bold())
                        .padding(.horizontal, 12)
                        .padding(.vertical, 4)
                        .background(appState.displayPlanUsesPremiumAccent ? Color.purple.opacity(0.3) : Color.gray.opacity(0.3))
                        .foregroundStyle(appState.displayPlanUsesPremiumAccent ? .purple : .gray)
                        .cornerRadius(12)
                    Spacer()
                }
            }

            if let snap = playerXpHub.snapshot {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(L10n.t("top.level", locale: locale, namespace: "dashboard"))
                            .font(.caption.bold())
                            .foregroundStyle(.gray)
                        Spacer()
                        Text("Lv.\(snap.level)")
                            .font(.subheadline.bold())
                            .foregroundStyle(.cyan)
                    }
                    ProgressView(
                        value: {
                            let cap = max(snap.nextLevelXp, 1)
                            return Double(min(snap.inLevelXp, cap))
                        }(),
                        total: Double(max(snap.nextLevelXp, 1))
                    )
                        .progressViewStyle(.linear)
                        .tint(.cyan)
                    Text(
                        {
                            let cap = max(snap.nextLevelXp, 1)
                            let rem = max(cap - snap.inLevelXp, 0)
                            return L10n.t("top.nextLevelXp", locale: locale, namespace: "dashboard", params: ["remaining": String(rem), "current": String(snap.inLevelXp), "cap": String(cap)])
                        }()
                    )
                        .font(.caption2)
                        .foregroundStyle(.gray)
                }
                .padding(.top, 4)
            }
        }
        .padding(20)
        .background(Color(hex: "1e293b"))
        .cornerRadius(16)
    }

    // MARK: - Membership Banner

    private var membershipBanner: some View {
        VStack(spacing: 8) {
            Text(L10n.t("top.unlockPremiumTitle", locale: locale, namespace: "dashboard"))
                .font(.subheadline.bold())
                .foregroundStyle(.white)

            Text(L10n.t("top.unlockPremiumSubtitle", locale: locale, namespace: "dashboard"))
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .frame(maxWidth: .infinity)
        .padding(16)
        .background(
            LinearGradient(
                colors: [Color.purple.opacity(0.3), Color.pink.opacity(0.3)],
                startPoint: .leading,
                endPoint: .trailing
            )
        )
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.purple.opacity(0.5), lineWidth: 1)
        )
    }

    // MARK: - Dashboard notice

    @ViewBuilder
    private var dashboardNoticeCard: some View {
        if let notice = dashboardNotice {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Image(systemName: "megaphone.fill")
                        .foregroundStyle(Color(hex: "fbbf24"))
                    Text(notice.title)
                        .font(.headline)
                        .foregroundStyle(.white)
                }

                Text(notice.body)
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)

                Button {
                    applyDashboardNoticeAction(notice)
                } label: {
                    HStack(spacing: 6) {
                        Text(notice.actionLabel)
                            .font(.subheadline.bold())
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(Color(hex: "d97706").opacity(0.85))
                    .cornerRadius(20)
                }
            }
            .padding(16)
            .background(Color(hex: "1e293b"))
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(hex: "f59e0b").opacity(0.35), lineWidth: 1)
            )
        }
    }

    @ViewBuilder
    private var coachingBannerCard: some View {
        if let banner = coachingBanner {
            CoachingBannerCard(
                banner: banner,
                coachingSubscribed: coachingBannerSubscribed,
                locale: locale,
                onCoaching: { showCoachingHub = true },
                onCoachingInfo: { showCoachingInfo = true },
                onExternal: { openURL($0) }
            )
        }
    }

    private func applyDashboardNoticeAction(_ notice: DashboardNoticeRow) {
        guard let kind = DashboardNoticeActionKind(rawValue: notice.actionKind) else { return }
        switch kind {
        case .external:
            guard let url = DashboardNoticeNavigation.externalURL(from: notice.actionTarget) else { return }
            openURL(url)
        case .tab:
            guard let tab = DashboardNoticeNavigation.tab(from: notice.actionTarget) else { return }
            appState.requestedTab = tab
        }
    }

    // MARK: - Defense / Training guidance

    @ViewBuilder
    private var defenseGuidanceCard: some View {
        if defenseTrainingGuidance != .none {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Image(systemName: defenseTrainingGuidance == .openTraining
                          ? "figure.strengthtraining.traditional"
                          : "gamecontroller.fill")
                        .foregroundStyle(.green)
                    Text(L10n.t("guidance.recommendedNext", locale: locale, namespace: "dashboard"))
                        .font(.headline)
                        .foregroundStyle(.white)
                }

                if let bodyCopy = DefenseTrainingGuidanceResolver.bodyCopy(
                    for: defenseTrainingGuidance,
                    locale: locale,
                    todayStreakUpdated: todayStreakUpdated
                ) {
                    Text(bodyCopy)
                        .font(.subheadline)
                        .foregroundStyle(.gray)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                Button {
                    applyDefenseTrainingGuidance(defenseTrainingGuidance)
                } label: {
                    HStack(spacing: 6) {
                        Text(
                            DefenseTrainingGuidanceResolver.primaryLabel(
                                for: defenseTrainingGuidance,
                                locale: locale,
                                todayStreakUpdated: todayStreakUpdated
                            ) ?? ""
                        )
                        .font(.subheadline.bold())
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(Color.green.opacity(0.75))
                    .cornerRadius(20)
                }
            }
            .padding(16)
            .background(Color(hex: "1e293b"))
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color.green.opacity(0.35), lineWidth: 1)
            )
        }
    }

    private func applyDefenseTrainingGuidance(_ guidance: DefenseTrainingGuidance) {
        switch guidance {
        case .openDefense(_, let nodeId, _, let reason):
            if reason == .tutorial, let userId = profile?.id {
                AnalyticsTracker.trackTutorialBegin(userId: userId, tutorialName: "defense_input_setup")
            }
            appState.requestedTab = .play
            appState.pendingDefenseNodeId = nodeId
        case .defenseBlockComplete:
            if hasActiveTopPresentation {
                queuePresentationAfterDismiss(.presentBlockComplete)
            } else {
                showBlockCompleteSheet = true
            }
        case .openTraining:
            appState.requestedTab = .training
        case .none:
            break
        }
    }

    // MARK: - Stats

    private var statsCard: some View {
        Group {
            if let stats = userStats {
                VStack(alignment: .leading, spacing: 12) {
                    Text(L10n.t("top.statsTitle", locale: locale, namespace: "dashboard"))
                        .font(.headline)
                        .foregroundStyle(.white)

                    HStack(spacing: 16) {
                        StatItem(
                            icon: "checkmark.circle.fill",
                            value: "\(stats.lessonCompletedCount)",
                            label: L10n.t("top.questsCleared", locale: locale, namespace: "dashboard"),
                            color: .green
                        )
                        StatItem(
                            icon: "shield.fill",
                            value: "\(stats.defenseClearCount)",
                            label: L10n.t("top.defenseCleared", locale: locale, namespace: "dashboard"),
                            color: .mint
                        )
                        StatItem(
                            icon: "target",
                            value: "\(stats.trainingGoalClearCount)",
                            label: L10n.t("top.trainingGoals", locale: locale, namespace: "dashboard"),
                            color: .indigo
                        )
                    }
                }
                .padding(16)
                .background(Color(hex: "1e293b"))
                .cornerRadius(12)
            }
        }
    }

    // MARK: - Announcements

    private var announcementCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Image(systemName: "bell.fill")
                    .foregroundStyle(.yellow)
                Text(L10n.t("dashboard.announcementsTitle", locale: locale))
                    .font(.headline)
                    .foregroundStyle(.white)
            }

            if let latest = announcements.first {
                let bodyMarkdown = latest.localizedContent(locale)
                let previewText = AnnouncementMarkdownParsing.plainPreview(from: bodyMarkdown)
                NavigationLink(destination: AnnouncementDetailView(announcement: latest)) {
                    HStack(alignment: .top, spacing: 8) {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(latest.localizedTitle(locale))
                                .font(.subheadline.bold())
                                .foregroundStyle(.white)
                                .multilineTextAlignment(.leading)
                            if let thumbURL = AnnouncementMarkdownParsing.firstImageURL(in: bodyMarkdown) {
                                AnnouncementDashboardThumbnail(url: thumbURL)
                            }
                            if !previewText.isEmpty {
                                Text(previewText)
                                    .font(.caption)
                                    .foregroundStyle(.gray)
                                    .lineLimit(3)
                                    .multilineTextAlignment(.leading)
                            }
                            Text(latest.createdAt.formatted(date: .abbreviated, time: .omitted))
                                .font(.caption2)
                                .foregroundStyle(.gray.opacity(0.6))
                        }
                        Spacer(minLength: 4)
                        Image(systemName: "chevron.right")
                            .font(.caption)
                            .foregroundStyle(.gray.opacity(0.7))
                            .padding(.top, 2)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(hex: "334155"))
                    .cornerRadius(8)
                }
                .buttonStyle(.plain)
                .accessibilityHint(L10n.t("top.tapToReadAnnouncement", locale: locale, namespace: "dashboard"))
            } else {
                Text(L10n.t("dashboard.noAnnouncements", locale: locale))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(Color(hex: "334155"))
                    .cornerRadius(8)
            }

            NavigationLink(destination: AnnouncementListView()) {
                HStack {
                    Text(L10n.t("dashboard.viewAllAnnouncements", locale: locale))
                        .font(.subheadline)
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.caption)
                }
                .foregroundStyle(.blue)
            }
        }
        .padding(16)
        .background(Color(hex: "1e293b"))
        .cornerRadius(12)
    }

    private var achievementCard: some View {
        NavigationLink(destination: AchievementListView()) {
            HStack(spacing: 14) {
                ZStack {
                    Circle()
                        .fill(Color(hex: "451a03").opacity(0.55))
                    Image(systemName: "medal.fill")
                        .font(.title2)
                        .foregroundStyle(Color(hex: "fbbf24"))
                }
                .frame(width: 52, height: 52)

                VStack(alignment: .leading, spacing: 5) {
                    Text(L10n.t("top.earnedTitles", locale: locale, namespace: "dashboard"))
                        .font(.headline)
                        .foregroundStyle(.white)
                    Text(L10n.t("top.titlesProgress", locale: locale, namespace: "dashboard", params: ["earned": String(earnedBadges.count), "total": String(AchievementBadgeCatalog.totalCount)]))
                        .font(.subheadline)
                        .foregroundStyle(.gray)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.gray)
            }
            .padding(16)
            .background(Color(hex: "1e293b"))
            .cornerRadius(12)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Prewarm

    private func scheduleGlobalGamePrewarmIfNeeded() {
        guard !didScheduleGlobalGamePrewarm else { return }
        didScheduleGlobalGamePrewarm = true
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 200_000_000)
            SurvivalGameAudio.shared.prewarmIfNeeded()
            NoteInputManager.shared.prewarmVoiceKernelIfNeeded()
            EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
        }
    }

    // MARK: - Data Loading

    private func fetchDashboardAnnouncements() async {
        let currentLocale = locale
        do {
            announcements = try await SupabaseService.shared.fetchActiveAnnouncements(locale: currentLocale)
        } catch {
            announcements = []
        }
    }

    private func fetchDashboardNoticeCard() async {
        let currentLocale = locale
        do {
            dashboardNotice = try await SupabaseService.shared.fetchPublishedDashboardNotice(locale: currentLocale)
        } catch {
            dashboardNotice = nil
        }
    }

    private func fetchCoachingBannerCard() async {
        guard let profile else {
            coachingBanner = nil
            return
        }
        let currentLocale = locale
        let entitlement = await SupabaseService.shared.fetchCoachingEntitlement()
        let subscribed = !entitlement.failed && CoachingAccess.canAccessCoaching(
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            entitlementState: entitlement.entitlementState
        )
        coachingBannerSubscribed = subscribed
        do {
            coachingBanner = try await SupabaseService.shared.fetchCoachingDashboardBanner(
                platform: "ios",
                locale: currentLocale,
                audienceState: subscribed ? "subscribed" : "unsubscribed"
            )
        } catch {
            coachingBanner = nil
        }
    }

    private func loadData() async {
        await fetchDashboardAnnouncements()
        await fetchDashboardNoticeCard()
        await fetchCoachingBannerCard()

        guard let userId = profile?.id else {
            coachingBanner = nil
            userStats = nil
            earnedBadges = []
            defenseTrainingGuidance = .none
            todayStreakUpdated = false
            return
        }

        async let statsTask: UserStats? = {
            do {
                return try await SupabaseService.shared.fetchUserStats(userId: userId)
            } catch {
                return nil
            }
        }()

        async let badgeCatalogTask = AchievementBadgeI18nCache.ensureLoaded()

        async let badgeTask: [SupabaseService.UserBadgeRow] = {
            do {
                return try await SupabaseService.shared.fetchUserBadges(userId: userId)
            } catch {
                return []
            }
        }()

        async let defenseDataTask: (blocks: [PlayMapBlock], nodes: [PlayMapNode], clears: [PlayMapNodeClear])? = {
            do {
                async let blocksTask = SupabaseService.shared.fetchPlayMapBlocks(mode: .defense)
                async let nodesTask = SupabaseService.shared.fetchPlayMapNodes(mode: .defense)
                async let clearsTask = SupabaseService.shared.fetchPlayMapNodeClears(mode: .defense)
                return try await (blocksTask, nodesTask, clearsTask)
            } catch {
                return nil
            }
        }()

        async let launchModalEnabledTask = SupabaseService.shared.fetchCoachingLaunchModalEnabled()

        async let streakUpdatedTask = DefenseTrainingGuidanceResolver.loadTodayStreakUpdated(
            profile: appState.profile
        )

        let (loadedStats, loadedBadges, loadedDefenseData, launchModalEnabled, loadedStreakUpdated, _) = await (
            statsTask,
            badgeTask,
            defenseDataTask,
            launchModalEnabledTask,
            streakUpdatedTask,
            badgeCatalogTask
        )
        userStats = loadedStats
        earnedBadges = loadedBadges

        let resolvedGuidance: DefenseTrainingGuidance = {
            guard let loadedDefenseData else { return .none }
            let clearedNodeIds = Set(loadedDefenseData.clears.map(\.nodeId))
            return DefenseTrainingGuidanceResolver.resolve(
                isPremium: appState.isPremium,
                blocks: loadedDefenseData.blocks,
                nodes: loadedDefenseData.nodes,
                clearedNodeIds: clearedNodeIds,
                locale: locale
            )
        }()
        defenseTrainingGuidance = resolvedGuidance
        todayStreakUpdated = loadedStreakUpdated

        if !appState.isPremium {
            let candidates = await SoftLandingOfferLoader.fetchCandidates(userId: userId)
            softLandingNextCandidate = SoftLandingFreeTier.resolveNextSoftLandingCourse(candidates: candidates)
        } else {
            softLandingNextCandidate = nil
        }
        await playerXpHub.refreshFromServer()

        if appState.pendingDefenseGuidanceAutoStart {
            appState.pendingDefenseGuidanceAutoStart = false
            if resolvedGuidance != .none {
                applyDefenseTrainingGuidance(resolvedGuidance)
            }
        } else if CoachingAccess.shouldShowLaunchModal(
            enabled: launchModalEnabled,
            canOpenCoaching: coachingBannerSubscribed,
            alreadyShown: CoachingLaunchModalPreferences.alreadyShown()
        ) {
            await MainActor.run {
                if !appState.isAppUpdateCheckComplete || appState.appUpdateNotice != nil {
                    pendingResumeAfterUpdateNotice = true
                } else {
                    showCoachingLaunchSheet = true
                }
            }
        }
    }

    private func handleSubscriptionSheetDismiss() {
        let entry = paywallEntryAtOpen
        guard !appState.isPremium, SoftLandingFreeTier.isSoftLandingPaywallSource(entry) else { return }
        Task {
            guard let userId = profile?.id else { return }
            let candidates = await SoftLandingOfferLoader.fetchCandidates(userId: userId)
            guard let next = SoftLandingFreeTier.resolveNextSoftLandingCourse(candidates: candidates) else { return }
            await MainActor.run {
                softLandingNextCandidate = next
                softLandingOfferEntry = SoftLandingFreeTier.offerEntry(for: entry)
                AnalyticsTracker.trackSoftLandingOfferViewed(
                    userId: userId,
                    courseId: next.course.id,
                    entry: softLandingOfferEntry.rawValue,
                    sequenceIndex: next.course.softLandingOrder ?? 0
                )
                showSoftLandingOffer = true
            }
        }
    }

    private func handleSoftLandingOfferAccept(_ candidate: SoftLandingCandidate) {
        if let userId = profile?.id {
            AnalyticsTracker.trackSoftLandingOfferAccepted(
                userId: userId,
                courseId: candidate.course.id,
                entry: softLandingOfferEntry.rawValue,
                sequenceIndex: candidate.course.softLandingOrder ?? 0
            )
        }
        showSoftLandingOffer = false
        guard let lessonId = SoftLandingFreeTier.nextBlock1LessonId(
            lessons: candidate.lessons,
            completedIds: candidate.completedLessonIds
        ),
              let lesson = candidate.lessons.first(where: { $0.id == lessonId }) else { return }
        queuePresentationAfterDismiss(.openLesson(lesson, autoStart: true))
    }

    private func openMainQuestLesson(_ lesson: Lesson, autoStart: Bool) {
        if appState.isPremium || (lesson.blockNumber ?? 1) <= MainQuestFreeTier.maxFreeBlockNumber {
            if lesson.orderIndex == 0, let userId = appState.profile?.id {
                AnalyticsTracker.trackTutorialBegin(userId: userId, tutorialName: "first_quest")
            }
            autoStartFirstQuestRequirement = autoStart
            mainQuestLessonToOpen = lesson
            return
        }
        subscriptionEntry = .dashboard
        paywallEntryAtOpen = .dashboard
        if hasActiveTopPresentation {
            queuePresentationAfterDismiss(.presentSubscription(.dashboard))
        } else {
            showSubscription = true
        }
    }

    private func queuePresentationAfterDismiss(_ step: TopPendingPresentationStep) {
        _ = presentationQueue.request(step, isPresenting: true)
    }

    private func runPendingPresentation() {
        guard let step = presentationQueue.consume() else { return }
        applyPresentationStep(step)
    }

    private func applyPresentationStep(_ step: TopPendingPresentationStep) {
        switch step {
        case .openLesson(let lesson, let autoStart):
            openMainQuestLesson(lesson, autoStart: autoStart)
        case .presentSubscription(let entry):
            subscriptionEntry = entry
            paywallEntryAtOpen = entry
            showSubscription = true
        case .presentBlockComplete:
            showBlockCompleteSheet = true
        }
    }

    private func handleSoftLandingOfferDismiss(_ candidate: SoftLandingCandidate) {
        if let userId = profile?.id {
            AnalyticsTracker.trackSoftLandingOfferDismissed(
                userId: userId,
                courseId: candidate.course.id,
                entry: softLandingOfferEntry.rawValue,
                sequenceIndex: candidate.course.softLandingOrder ?? 0
            )
        }
        GuidedSoftLandingPreferences.markSessionDismissed()
        showSoftLandingOffer = false
        appState.softLandingGuidanceActive = false
    }
}

// MARK: - Subviews

struct StatItem: View {
    let icon: String
    let value: String
    let label: String
    let color: Color

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(color)
            Text(value)
                .font(.title3.bold())
                .foregroundStyle(.white)
            Text(label)
                .font(.caption2)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .background(Color(hex: "0f172a").opacity(0.5))
        .cornerRadius(8)
    }
}

struct AchievementBadgeCategory: Identifiable, Equatable {
    let id: String
    let labelJa: String
    let labelEn: String

    func localizedLabel(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: nil, field: "label", ja: labelJa, en: labelEn, locale: locale)
    }
}

struct AchievementBadgeDefinition: Identifiable, Equatable {
    let id: String
    let categoryId: String
    let rank: Int
    let nameJa: String
    let nameEn: String
    let conditionJa: String
    let conditionEn: String
    let imagePath: String
    let isActive: Bool

    var imageURL: URL? {
        let base = Config.webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return URL(string: base + imagePath)
    }

    func localizedName(_ locale: AppLocale) -> String {
        L10n.localizedField(
            i18n: AchievementBadgeI18nCache.i18n(for: id),
            field: "name",
            ja: nameJa,
            en: nameEn,
            locale: locale
        )
    }

    func localizedCondition(_ locale: AppLocale) -> String {
        L10n.localizedField(
            i18n: AchievementBadgeI18nCache.i18n(for: id),
            field: "condition_text",
            ja: conditionJa,
            en: conditionEn,
            locale: locale
        )
    }
}

enum AchievementBadgeCatalog {
    static let categories: [AchievementBadgeCategory] = [
        AchievementBadgeCategory(id: "defense", labelJa: "フレーズディフェンス", labelEn: "Phrase Defense"),
        AchievementBadgeCategory(id: "defense_advanced", labelJa: "フレーズディフェンス クリア回数", labelEn: "Phrase Defense clears"),
        AchievementBadgeCategory(id: "player_level", labelJa: "到達レベル", labelEn: "Player level reached"),
        AchievementBadgeCategory(id: "quest_clear", labelJa: "クエストクリア数", labelEn: "Quest clears"),
        AchievementBadgeCategory(id: "training_goal", labelJa: "トレーニング目標", labelEn: "Training goals")
    ]

    static let definitions: [AchievementBadgeDefinition] = [
        AchievementBadgeDefinition(id: "defense_first_1", categoryId: "defense", rank: 1, nameJa: "ディフェンダー", nameEn: "Defender", conditionJa: "フレーズディフェンスを初めてクリア", conditionEn: "Clear your first Phrase Defense node", imagePath: "/achivement/achievement_monster_13.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_basic_all_2", categoryId: "defense", rank: 2, nameJa: "ディフェンス Basic 制覇", nameEn: "Defense Basic Master", conditionJa: "フレーズディフェンス Basic を全クリア", conditionEn: "Clear all Phrase Defense Basic nodes", imagePath: "/achivement/achievement_monster_19.png", isActive: false),
        AchievementBadgeDefinition(id: "defense_advanced_all_3", categoryId: "defense", rank: 3, nameJa: "ディフェンス Advanced 制覇", nameEn: "Defense Advanced Master", conditionJa: "フレーズディフェンス Advanced を全クリア", conditionEn: "Clear all Phrase Defense Advanced nodes", imagePath: "/achivement/achievement_monster_22.png", isActive: false),
        AchievementBadgeDefinition(id: "defense_advanced_clears_50", categoryId: "defense_advanced", rank: 1, nameJa: "累計50回クリア", nameEn: "50 Clears", conditionJa: "フレーズディフェンスを累計50回クリア", conditionEn: "Clear Phrase Defense 50 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_500", categoryId: "defense_advanced", rank: 2, nameJa: "累計500回クリア", nameEn: "500 Clears", conditionJa: "フレーズディフェンスを累計500回クリア", conditionEn: "Clear Phrase Defense 500 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_1000", categoryId: "defense_advanced", rank: 3, nameJa: "累計1000回クリア", nameEn: "1,000 Clears", conditionJa: "フレーズディフェンスを累計1000回クリア", conditionEn: "Clear Phrase Defense 1,000 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_10000", categoryId: "defense_advanced", rank: 4, nameJa: "累計10000回クリア", nameEn: "10,000 Clears", conditionJa: "フレーズディフェンスを累計10000回クリア", conditionEn: "Clear Phrase Defense 10,000 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_2", categoryId: "player_level", rank: 1, nameJa: "駆け出しプレイヤー", nameEn: "Rising Player", conditionJa: "プレイヤーレベル2に到達", conditionEn: "Reach player level 2", imagePath: "/achivement/achievement_monster_47.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_50", categoryId: "player_level", rank: 2, nameJa: "実力派プレイヤー", nameEn: "Skilled Player", conditionJa: "プレイヤーレベル50に到達", conditionEn: "Reach player level 50", imagePath: "/achivement/achievement_monster_49.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_100", categoryId: "player_level", rank: 3, nameJa: "熟練プレイヤー", nameEn: "Veteran Player", conditionJa: "プレイヤーレベル100に到達", conditionEn: "Reach player level 100", imagePath: "/achivement/achievement_monster_51.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_1", categoryId: "quest_clear", rank: 1, nameJa: "クエスト見習い", nameEn: "Quest Rookie", conditionJa: "クエストを1個完了", conditionEn: "Complete 1 quest", imagePath: "/achivement/achievement_monster_53.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_50", categoryId: "quest_clear", rank: 2, nameJa: "クエスト冒険者", nameEn: "Quest Adventurer", conditionJa: "クエストを50個完了", conditionEn: "Complete 50 quests", imagePath: "/achivement/achievement_monster_55.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_100", categoryId: "quest_clear", rank: 3, nameJa: "クエスト制覇者", nameEn: "Quest Champion", conditionJa: "クエストを100個完了", conditionEn: "Complete 100 quests", imagePath: "/achivement/achievement_monster_59.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_1", categoryId: "training_goal", rank: 1, nameJa: "トレーニング目標クリア", nameEn: "Training Goal Clear", conditionJa: "トレーニング目標を1個クリア", conditionEn: "Clear 1 training goal set", imagePath: "/achivement/achievement_monster_33.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_10", categoryId: "training_goal", rank: 2, nameJa: "トレーニング目標10個クリア", nameEn: "10 Training Goals Cleared", conditionJa: "トレーニング目標を10個クリア", conditionEn: "Clear 10 training goal sets", imagePath: "/achivement/achievement_monster_33.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_20", categoryId: "training_goal", rank: 3, nameJa: "トレーニング目標20個クリア", nameEn: "20 Training Goals Cleared", conditionJa: "トレーニング目標を20個クリア", conditionEn: "Clear 20 training goal sets", imagePath: "/achivement/achievement_monster_33.png", isActive: true)
    ]

    static var activeDefinitions: [AchievementBadgeDefinition] {
        definitions.filter(\.isActive)
    }

    static var displayDefinitions: [AchievementBadgeDefinition] { activeDefinitions }

    static var displayCategories: [AchievementBadgeCategory] { categories }

    static var totalCount: Int { activeDefinitions.count }

    static func definition(id: String) -> AchievementBadgeDefinition? {
        displayDefinitions.first { $0.id == id }
    }

    static func definitionsForCategory(_ categoryId: String) -> [AchievementBadgeDefinition] {
        displayDefinitions.filter { $0.categoryId == categoryId }
    }
}

struct AchievementListView: View {
    @EnvironmentObject var appState: AppState
    @State private var earnedBadges: [SupabaseService.UserBadgeRow] = []
    @State private var selectedBadge: AchievementBadgeDefinition?
    @State private var isLoading = true

    private var locale: AppLocale { appState.locale }
    private var earnedById: [String: SupabaseService.UserBadgeRow] {
        Dictionary(uniqueKeysWithValues: earnedBadges.map { ($0.badgeId, $0) })
    }

    var body: some View {
        ZStack {
            Color(hex: "0f172a").ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(L10n.t("top.titlesList", locale: locale, namespace: "dashboard"))
                                .font(.title2.bold())
                                .foregroundStyle(.white)
                            Text(L10n.t("top.titlesProgress", locale: locale, namespace: "dashboard", params: ["earned": String(earnedBadges.count), "total": String(AchievementBadgeCatalog.totalCount)]))
                                .font(.subheadline)
                                .foregroundStyle(.gray)
                        }
                        Spacer()
                    }

                    if isLoading {
                        ProgressView()
                            .tint(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 40)
                    } else {
                        LazyVStack(spacing: 14) {
                            ForEach(AchievementBadgeCatalog.displayCategories) { category in
                                achievementCategorySection(category)
                            }
                        }
                    }
                }
                .padding()
            }
        }
        .navigationTitle(L10n.t("top.titles", locale: locale, namespace: "dashboard"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task { await loadBadges() }
        .refreshable { await loadBadges() }
        .onAppear {
            SurvivalMapAudio.shared.stop()
        }
        .sheet(item: $selectedBadge) { badge in
            AchievementBadgeDetailSheet(
                badge: badge,
                earnedBadge: earnedById[badge.id],
                locale: locale
            )
        }
    }

    private func achievementCategorySection(_ category: AchievementBadgeCategory) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "medal.fill")
                    .foregroundStyle(Color(hex: "fbbf24"))
                Text(category.localizedLabel(locale))
                    .font(.headline)
                    .foregroundStyle(.white)
            }

            VStack(spacing: 10) {
                ForEach(AchievementBadgeCatalog.definitionsForCategory(category.id)) { badge in
                    achievementBadgeRow(badge)
                }
            }
        }
        .padding(16)
        .background(Color(hex: "1e293b"))
        .cornerRadius(12)
    }

    private func achievementBadgeRow(_ badge: AchievementBadgeDefinition) -> some View {
        let earned = earnedById[badge.id] != nil
        return Button {
            if earned {
                QuestJinglePlayer.playPreComplete()
            }
            selectedBadge = badge
        } label: {
            HStack(spacing: 14) {
                ZStack {
                    achievementMedalImage(badge: badge, earned: earned, size: 64)
                    if !earned {
                        Circle()
                            .fill(Color.black.opacity(0.35))
                        Image(systemName: "lock.fill")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.8))
                    }
                }
                .frame(width: 64, height: 64)

                VStack(alignment: .leading, spacing: 4) {
                    Text("Rank \(badge.rank)")
                        .font(.caption2.bold())
                        .foregroundStyle(Color(hex: "fde68a"))
                    Text(badge.localizedName(locale))
                        .font(.subheadline.bold())
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.leading)
                    Text(L10n.t(earned ? "top.earned" : "top.locked", locale: locale, namespace: "dashboard"))
                        .font(.caption)
                        .foregroundStyle(.gray)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.gray)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(hex: "0f172a").opacity(0.55))
            .cornerRadius(10)
        }
        .buttonStyle(.plain)
    }

    private func achievementMedalImage(
        badge: AchievementBadgeDefinition,
        earned: Bool,
        size: CGFloat
    ) -> some View {
        AsyncImage(url: badge.imageURL) { image in
            image
                .resizable()
                .scaledToFit()
        } placeholder: {
            Circle()
                .fill(Color(hex: "334155"))
                .overlay {
                    Image(systemName: "medal.fill")
                        .foregroundStyle(Color(hex: "94a3b8"))
                }
        }
        .frame(width: size, height: size)
        .saturation(earned ? 1 : 0)
        .opacity(earned ? 1 : 0.35)
    }

    private func loadBadges() async {
        isLoading = true
        defer { isLoading = false }

        await AchievementBadgeI18nCache.ensureLoaded()

        do {
            let granted = try await SupabaseService.shared.syncUserBadges()
            PlayerLevelHub.shared.ingestAchievementBadges(granted, locale: locale)
        } catch {
            /* 遅延付与に失敗しても一覧表示は続行 */
        }

        guard let userId = appState.profile?.id else {
            earnedBadges = []
            return
        }

        do {
            earnedBadges = try await SupabaseService.shared.fetchUserBadges(userId: userId)
        } catch {
            earnedBadges = []
        }
    }
}

private struct AchievementBadgeDetailSheet: View {
    let badge: AchievementBadgeDefinition
    let earnedBadge: SupabaseService.UserBadgeRow?
    let locale: AppLocale

    var body: some View {
        ZStack {
            Color(hex: "0f172a").ignoresSafeArea()

            VStack(spacing: 18) {
                Text(L10n.t("top.titleDetail", locale: locale, namespace: "dashboard"))
                    .font(.headline)
                    .foregroundStyle(Color(hex: "fde68a"))

                AsyncImage(url: badge.imageURL) { image in
                    image
                        .resizable()
                        .scaledToFit()
                } placeholder: {
                    Circle()
                        .fill(Color(hex: "334155"))
                        .overlay {
                            Image(systemName: "medal.fill")
                                .font(.largeTitle)
                                .foregroundStyle(Color(hex: "94a3b8"))
                        }
                }
                .frame(width: 150, height: 150)
                .saturation(earnedBadge == nil ? 0 : 1)
                .opacity(earnedBadge == nil ? 0.35 : 1)

                VStack(spacing: 6) {
                    Text(badge.localizedName(locale))
                        .font(.title3.bold())
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.center)
                    Text("Rank \(badge.rank)")
                        .font(.caption.bold())
                        .foregroundStyle(.gray)
                }

                VStack(alignment: .leading, spacing: 12) {
                    detailRow(
                        title: L10n.t("top.condition", locale: locale, namespace: "dashboard"),
                        body: badge.localizedCondition(locale)
                    )
                    detailRow(
                        title: L10n.t("top.earnedDate", locale: locale, namespace: "dashboard"),
                        body: earnedBadge.map { formattedDate($0.earnedAt) }
                            ?? L10n.t("top.notEarnedYet", locale: locale, namespace: "dashboard")
                    )
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                Spacer(minLength: 0)
            }
            .padding(24)
        }
        .presentationDetents([.medium])
    }

    private func detailRow(title: String, body: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.caption.bold())
                .foregroundStyle(.gray)
            Text(body)
                .font(.subheadline)
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: "1e293b"))
        .cornerRadius(10)
    }

    private func formattedDate(_ raw: String) -> String {
        let parserWithFraction = ISO8601DateFormatter()
        parserWithFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let parser = ISO8601DateFormatter()
        let date = parserWithFraction.date(from: raw) ?? parser.date(from: raw)
        guard let date else {
            return L10n.t("top.unknown", locale: locale, namespace: "dashboard")
        }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}
