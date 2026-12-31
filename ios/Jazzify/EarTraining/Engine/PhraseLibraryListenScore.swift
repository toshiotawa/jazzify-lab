import Foundation

struct PhraseLibraryListenPlayScore: Equatable {
    let xml: String
    let loopMeasures: Int
}

enum PhraseLibraryListenScore {
    private static let attributeCarryTags = ["divisions", "key", "time", "clef", "staves", "transpose"]

    static func playScore(
        xml: String,
        loopMeasures: Int,
        sectionMeasures: Int? = nil
    ) -> PhraseLibraryListenPlayScore {
        let fallbackMeasures = max(1, loopMeasures)
        let section: Int
        if let sectionMeasures, sectionMeasures > 0, sectionMeasures <= loopMeasures {
            section = sectionMeasures
        } else {
            section = loopMeasures
        }
        guard section >= 2, section % 2 == 0 else {
            return PhraseLibraryListenPlayScore(xml: xml, loopMeasures: fallbackMeasures)
        }
        let listenCount = section / 2
        let playCount = section / 2
        guard let root = ChordOsmdXmlParser.parse(xml) else {
            return PhraseLibraryListenPlayScore(xml: xml, loopMeasures: fallbackMeasures)
        }
        let parts = partContainers(in: root)
        for part in parts {
            let measures = childElements(named: "measure", in: part)
            if measures.count < listenCount + playCount {
                return PhraseLibraryListenPlayScore(xml: xml, loopMeasures: fallbackMeasures)
            }
        }
        for part in parts {
            let measures = childElements(named: "measure", in: part)
            let carried = collectCarriedAttributes(measures: measures, untilExclusive: listenCount)
            let kept = Array(measures[listenCount..<(listenCount + playCount)])
            let keptIds = Set(kept.map { ObjectIdentifier($0) })
            part.children.removeAll { child in
                if case let .element(element) = child, element.name == "measure" {
                    return !keptIds.contains(ObjectIdentifier(element))
                }
                return false
            }
            for (index, measure) in kept.enumerated() {
                setAttribute(measure, name: "number", value: String(index + 1))
            }
            if let first = kept.first {
                ensureMeasureAttributes(first, carried: carried)
            }
            stripOrphanNotationEnds(kept)
        }
        let serialized = ChordOsmdXmlSerializer.stringify(root)
        return PhraseLibraryListenPlayScore(
            xml: EarTrainingChordOsmdMusicXmlNormalizer.ensureMusicXmlDeclaration(serialized),
            loopMeasures: playCount
        )
    }

    private static func partContainers(in root: ChordOsmdXmlElement) -> [ChordOsmdXmlElement] {
        let parts = descendantElements(named: "part", in: root)
        return parts.isEmpty ? [root] : parts
    }

    private static func descendantElements(named target: String, in root: ChordOsmdXmlElement) -> [ChordOsmdXmlElement] {
        var out: [ChordOsmdXmlElement] = []
        func visit(_ element: ChordOsmdXmlElement) {
            if element.name == target { out.append(element) }
            for child in element.children {
                if case let .element(next) = child { visit(next) }
            }
        }
        visit(root)
        return out
    }

    private static func childElements(named target: String, in parent: ChordOsmdXmlElement) -> [ChordOsmdXmlElement] {
        parent.children.compactMap { child in
            if case let .element(element) = child, element.name == target { return element }
            return nil
        }
    }

    private static func firstChild(named target: String, in parent: ChordOsmdXmlElement) -> ChordOsmdXmlElement? {
        childElements(named: target, in: parent).first
    }

    private static func collectCarriedAttributes(
        measures: [ChordOsmdXmlElement],
        untilExclusive: Int
    ) -> [(String, ChordOsmdXmlElement)] {
        var carried: [String: ChordOsmdXmlElement] = [:]
        for index in 0..<min(untilExclusive, measures.count) {
            guard let attributes = firstChild(named: "attributes", in: measures[index]) else { continue }
            for tag in attributeCarryTags {
                if let node = firstChild(named: tag, in: attributes) {
                    carried[tag] = node
                }
            }
        }
        return attributeCarryTags.compactMap { tag in
            guard let node = carried[tag] else { return nil }
            return (tag, node)
        }
    }

    private static func ensureMeasureAttributes(
        _ measure: ChordOsmdXmlElement,
        carried: [(String, ChordOsmdXmlElement)]
    ) {
        guard !carried.isEmpty else { return }
        let attributes: ChordOsmdXmlElement
        if let existing = firstChild(named: "attributes", in: measure) {
            attributes = existing
        } else {
            let created = ChordOsmdXmlElement(name: "attributes")
            measure.children.insert(.element(created), at: 0)
            attributes = created
        }
        for (tag, source) in carried where firstChild(named: tag, in: attributes) == nil {
            attributes.children.append(.element(deepCopy(source)))
        }
    }

    private static func stripOrphanNotationEnds(_ measures: [ChordOsmdXmlElement]) {
        var openTies = Set<String>()
        var openTied = Set<String>()
        var openSlurs = Set<String>()
        for measure in measures {
            for note in descendantElements(named: "note", in: measure) {
                let staff = textContent(ofFirst: "staff", in: note) ?? "1"
                let voice = textContent(ofFirst: "voice", in: note) ?? "1"
                let tieKey = staff + ":" + voice
                filterNamed(note, name: "tie") { element in
                    let type = attribute(named: "type", on: element)
                    if type == "start" { openTies.insert(tieKey) }
                    if type == "stop" {
                        if openTies.contains(tieKey) {
                            openTies.remove(tieKey)
                            return true
                        }
                        return false
                    }
                    return true
                }
                filterNamed(note, name: "tied") { element in
                    let type = attribute(named: "type", on: element)
                    if type == "start" { openTied.insert(tieKey) }
                    if type == "stop" {
                        if openTied.contains(tieKey) {
                            openTied.remove(tieKey)
                            return true
                        }
                        return false
                    }
                    return true
                }
                filterNamed(note, name: "slur") { element in
                    let type = attribute(named: "type", on: element)
                    let number = attribute(named: "number", on: element) ?? "1"
                    if type == "start" { openSlurs.insert(number) }
                    if type == "stop" {
                        if openSlurs.contains(number) {
                            openSlurs.remove(number)
                            return true
                        }
                        return false
                    }
                    return true
                }
            }
        }
    }

    private static func filterNamed(
        _ root: ChordOsmdXmlElement,
        name: String,
        keep: (ChordOsmdXmlElement) -> Bool
    ) {
        func visit(_ element: ChordOsmdXmlElement) {
            element.children.removeAll { child in
                if case let .element(node) = child, node.name == name {
                    return !keep(node)
                }
                return false
            }
            for child in element.children {
                if case let .element(next) = child { visit(next) }
            }
        }
        visit(root)
    }

    private static func textContent(ofFirst name: String, in parent: ChordOsmdXmlElement) -> String? {
        guard let child = firstDescendant(named: name, in: parent) else { return nil }
        var text = ""
        for item in child.children {
            if case let .text(value) = item { text += value }
        }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func firstDescendant(named target: String, in root: ChordOsmdXmlElement) -> ChordOsmdXmlElement? {
        for child in root.children {
            if case let .element(element) = child {
                if element.name == target { return element }
                if let nested = firstDescendant(named: target, in: element) { return nested }
            }
        }
        return nil
    }

    private static func attribute(named key: String, on element: ChordOsmdXmlElement) -> String? {
        element.attributes.first(where: { $0.name == key })?.value
    }

    private static func setAttribute(_ element: ChordOsmdXmlElement, name: String, value: String) {
        if let index = element.attributes.firstIndex(where: { $0.name == name }) {
            element.attributes[index] = (name: name, value: value)
        } else {
            element.attributes.append((name: name, value: value))
        }
    }

    private static func deepCopy(_ source: ChordOsmdXmlElement) -> ChordOsmdXmlElement {
        let copy = ChordOsmdXmlElement(name: source.name)
        copy.attributes = source.attributes
        copy.children = source.children.map { child in
            switch child {
            case let .text(text):
                return .text(text)
            case let .element(element):
                return .element(deepCopy(element))
            }
        }
        return copy
    }
}
