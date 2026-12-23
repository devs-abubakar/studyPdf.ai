import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer'

const styles = StyleSheet.create({
    page: { padding: 40, fontFamily: 'Helvetica', backgroundColor: '#ffffff' },
    title: { fontSize: 26, marginBottom: 22, color: '#1a365d', fontWeight: 'bold' },
    moduleContainer: { marginBottom: 20 },
    subheading: { fontSize: 15, color: '#2b6cb0', marginBottom: 10, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingBottom: 4, fontWeight: 'bold' },
    bulletPoint: { fontSize: 11, color: '#4a5568', paddingLeft: 12, marginBottom: 4, lineHeight: 1.4 },
    noteBox: { marginTop: 8, padding: 10, backgroundColor: '#fffaf0', borderLeftWidth: 4, borderLeftColor: '#dd6b20' },
    noteText: { fontSize: 10, color: '#dd6b20', marginBottom: 2, lineHeight: 1.35 }
})

export function PdfTemplate({ data }) {
    const modules = Array.isArray(data?.modules) ? data.modules : []

    return (
        <Document>
            <Page size="A4" style={styles.page}>
                <Text style={styles.title}>{data?.title ?? 'Study Guide'}</Text>

                {modules.map((mod, mIdx) => (
                    <View key={mIdx} style={styles.moduleContainer}>
                        <Text style={styles.subheading}>{mod.subHeading}</Text>

                        {mod.keyPoints?.map((point, pIdx) => (
                            <Text key={pIdx} style={styles.bulletPoint}>
                                • {point}
                            </Text>
                        ))}

                        {mod.importantNotes && mod.importantNotes.length > 0 && (
                            <View style={styles.noteBox}>
                                {mod.importantNotes.map((note, nIdx) => (
                                    <Text key={nIdx} style={styles.noteText}>
                                        Quick Review: {note}
                                    </Text>
                                ))}
                            </View>
                        )}
                    </View>
                ))}
            </Page>
        </Document>
    )
}
