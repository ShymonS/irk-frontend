import { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

const ITEMS_PER_PAGE = 20;

function CandidatesList() {
    const navigate = useNavigate();
    const { recruitmentId } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();

    // Obsługa trybu widoku: 'all' | 'qualified' | 'reserve' (z zachowaniem zgodności dla ?qualified=true)
    const filterMode = searchParams.get('filter')
        || (searchParams.get('qualified') === 'true' ? 'qualified' : 'all');

    const [applications, setApplications] = useState([]);
    const [recruitment, setRecruitment] = useState(null);
    const [recruitmentName, setRecruitmentName] = useState("Ładowanie...");
    const [loading, setLoading] = useState(true);
    const [selectedApp, setSelectedApp] = useState(null);
    const [documents, setDocuments] = useState({});
    const [currentPage, setCurrentPage] = useState(1);
    const [isPrinting, setIsPrinting] = useState(false);

    useEffect(() => {
        const fetchApplications = async () => {
            try {
                const response = await fetch(`http://localhost:8081/api/applications/recruitment/${recruitmentId}`, {
                    credentials: 'include'
                });

                if (response.ok) {
                    const data = await response.json();

                    const sortedData = data.sort((a, b) => (b.points || 0) - (a.points || 0));

                    setApplications(sortedData);

                    const docsMap = {};
                    sortedData.forEach(app => {
                        if (app.documents) {
                            docsMap[app.id] = app.documents;
                        }
                    });
                    setDocuments(docsMap);

                    if (sortedData.length > 0 && sortedData[0].recruitment) {
                        setRecruitment(sortedData[0].recruitment);
                        setRecruitmentName(sortedData[0].recruitment.name);
                    } else {
                        setRecruitmentName("Wybrana rekrutacja (Brak kandydatów)");
                    }
                } else {
                    console.error("Błąd pobierania kandydatów");
                    setRecruitmentName("Błąd ładowania");
                }
            } catch (err) {
                console.error("Błąd połączenia z serwerem", err);
            } finally {
                setLoading(false);
            }
        };

        fetchApplications();
    }, [recruitmentId]);

    // Reset strony do 1 przy zmianie filtra lub rekrutacji
    useEffect(() => {
        setCurrentPage(1);
    }, [filterMode, recruitmentId]);

    // Nasłuchiwanie drukowania, aby wydrukować pełną listę
    useEffect(() => {
        const handleBeforePrint = () => setIsPrinting(true);
        const handleAfterPrint = () => setIsPrinting(false);

        window.addEventListener('beforeprint', handleBeforePrint);
        window.addEventListener('afterprint', handleAfterPrint);

        return () => {
            window.removeEventListener('beforeprint', handleBeforePrint);
            window.removeEventListener('afterprint', handleAfterPrint);
        };
    }, []);

    const handlePrint = () => {
        setIsPrinting(true);
        setTimeout(() => {
            window.print();
        }, 50);
    };

    const handleDocumentStatusChange = async (appId, docId, newStatus) => {
        try {
            const response = await fetch(`http://localhost:8081/api/documents/${docId}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ status: newStatus }),
                credentials: 'include'
            });

            if (response.ok) {
                setDocuments(prev => ({
                    ...prev,
                    [appId]: prev[appId].map(doc => doc.id === docId ? { ...doc, status: newStatus } : doc)
                }));

                setSelectedApp(prev => {
                    if (!prev || prev.id !== appId) return prev;
                    return { ...prev };
                });

                console.log(`Zapisano status w bazie danych dla dokumentu ID ${docId}`);
            } else {
                alert("Nie udało się zaktualizować statusu dokumentu na serwerze.");
            }
        } catch (err) {
            console.error("Błąd sieci podczas komunikacji z backendem:", err);
            alert("Błąd połączenia z serwerem.");
        }
    };

    const getGeneralDocumentsStatus = (appId) => {
        const docs = documents[appId];
        if (!docs || docs.length === 0) return "Brak";
        const allDelivered = docs.every(doc => doc.status === "Dostarczone");
        return allDelivered ? "Dostarczone" : "Niedostarczone";
    };

    const getStatusStyle = (status) => {
        switch (status) {
            case "ZAKWALIFIKOWANY": return { backgroundColor: '#f6ffed', color: '#52c41a', border: '1px solid #b7eb8f' };
            case "LISTA REZERWOWA": return { backgroundColor: '#fff7e6', color: '#faad14', border: '1px solid #ffe58f' };
            case "ODRZUCONY": return { backgroundColor: '#fff1f0', color: '#f5222d', border: '1px solid #ffa39e' };
            default: return { backgroundColor: '#e6f7ff', color: '#1890ff', border: '1px solid #91d5ff' };
        }
    };

    const getDocStatusStyle = (status) => {
        return status === "Dostarczone"
            ? { backgroundColor: '#f6ffed', color: '#52c41a', border: '1px solid #b7eb8f' }
            : { backgroundColor: '#fff1f0', color: '#ff4d4f', border: '1px solid #ffa39e' };
    };

    const isRecruitmentClosed = recruitment && (
        recruitment.active === false ||
        recruitment.isActive === false ||
        (recruitment.endDate && new Date(recruitment.endDate) < new Date())
    );

    const displayedApplications = applications.filter(app => {
        const status = app.status?.toUpperCase();
        if (filterMode === 'qualified') return status === "ZAKWALIFIKOWANY";
        if (filterMode === 'reserve') return status === "LISTA REZERWOWA";
        return true;
    });

    const totalPages = Math.max(1, Math.ceil(displayedApplications.length / ITEMS_PER_PAGE));
    const safeCurrentPage = Math.min(currentPage, totalPages);
    const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;

    // Podczas drukowania renderujemy wszystkich kandydatów z aktualnego filtra, na ekranie – wycinek strony
    const visibleApplications = isPrinting
        ? displayedApplications
        : displayedApplications.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    const handleFilterChange = (mode) => {
        if (mode === 'all') {
            setSearchParams({}, { replace: true });
        } else {
            setSearchParams({ filter: mode }, { replace: true });
        }
    };

    const getHeaderTitle = () => {
        if (filterMode === 'qualified') return 'Lista zakwalifikowanych: ';
        if (filterMode === 'reserve') return 'Lista rezerwowa: ';
        return 'Kandydaci: ';
    };

    const getEmptyTableMessage = () => {
        if (filterMode === 'qualified') return 'Brak zakwalifikowanych kandydatów w tej rekrutacji.';
        if (filterMode === 'reserve') return 'Brak kandydatów na liście rezerwowej w tej rekrutacji.';
        return 'Brak kandydatów w tej rekrutacji.';
    };

    if (loading) return <div>Ładowanie kandydatów...</div>;

    return (
        <div className="candidates-container">
            <style>{`
                @media print {
                    body * {
                        visibility: hidden;
                    }
                    .candidates-container,
                    .candidates-container * {
                        visibility: visible;
                    }
                    .candidates-container {
                        position: absolute;
                        left: 0;
                        top: 0;
                        width: 100%;
                        margin: 0;
                        padding: 0;
                    }
                    .no-print,
                    .col-actions {
                        display: none !important;
                    }
                    .candidates-table-card {
                        box-shadow: none !important;
                        border: none !important;
                    }
                    .candidates-table {
                        width: 100% !important;
                        border-collapse: collapse;
                    }
                    .candidates-table th,
                    .candidates-table td {
                        border-bottom: 1px solid #d9d9d9 !important;
                        padding: 8px !important;
                        color: #000 !important;
                    }
                    .candidates-table td span {
                        background-color: transparent !important;
                        border: none !important;
                        border-radius: 0 !important;
                        padding: 0 !important;
                        color: #000 !important;
                        font-weight: normal !important;
                    }
                }
            `}</style>

            <div className="no-print" style={{ textAlign: 'left', marginBottom: '15px' }}>
                <button onClick={() => navigate(-1)} className="back-button">
                    Powrót do listy rekrutacji
                </button>
            </div>

            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '15px',
                marginBottom: '30px',
                paddingBottom: '15px',
                borderBottom: '1px solid #e8e8e8'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '4px', height: '30px', backgroundColor: '#1890ff', borderRadius: '2px' }}></div>
                    <div>
                        <h1 style={{ fontSize: '24px', fontWeight: '600', color: '#262626', margin: 0 }}>
                            {getHeaderTitle()}
                            <span style={{ color: '#1890ff' }}>{recruitmentName}</span>
                        </h1>
                        <p className="no-print" style={{ margin: 0, color: '#8c8c8c', fontSize: '14px' }}>
                            Wyświetlono: {visibleApplications.length} z {displayedApplications.length} kandydatów
                        </p>
                    </div>
                </div>

                <div className="no-print" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {isRecruitmentClosed && (
                        <>
                            <button
                                onClick={() => handleFilterChange('all')}
                                style={{
                                    backgroundColor: filterMode === 'all' ? '#262626' : '#f0f0f0',
                                    color: filterMode === 'all' ? 'white' : '#262626',
                                    border: '1px solid #d9d9d9',
                                    padding: '10px 16px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: '600'
                                }}
                            >
                                Wszyscy
                            </button>

                            <button
                                onClick={() => handleFilterChange('qualified')}
                                style={{
                                    backgroundColor: filterMode === 'qualified' ? '#52c41a' : '#f6ffed',
                                    color: filterMode === 'qualified' ? 'white' : '#52c41a',
                                    border: '1px solid #b7eb8f',
                                    padding: '10px 16px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: '600'
                                }}
                            >
                                Zakwalifikowani
                            </button>

                            <button
                                onClick={() => handleFilterChange('reserve')}
                                style={{
                                    backgroundColor: filterMode === 'reserve' ? '#faad14' : '#fff7e6',
                                    color: filterMode === 'reserve' ? 'white' : '#faad14',
                                    border: '1px solid #ffe58f',
                                    padding: '10px 16px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: '600'
                                }}
                            >
                                Lista rezerwowa
                            </button>
                        </>
                    )}

                    <button className="button" style={{
                        backgroundColor: '#0056b3',
                        color: 'white',
                        border: 'none',
                        padding: '10px 20px',
                        borderRadius: '8px',
                        cursor: 'pointer'
                    }} onClick={handlePrint}>
                        🖨️ Drukuj listę
                    </button>
                </div>
            </div>

            <div className="candidates-table-card">
                <table className="candidates-table">
                    <thead>
                        <tr>
                            <th style={{ width: '60px' }}>ID</th>
                            <th>Imię i nazwisko</th>
                            <th>Email</th>
                            <th style={{ textAlign: 'center' }}>Punkty</th>
                            <th style={{ textAlign: 'center' }}>Dokumenty</th>
                            <th style={{ textAlign: 'center' }}>Status</th>
                            <th className="no-print" style={{ textAlign: 'center' }}>Akcje</th>
                        </tr>
                    </thead>
                    <tbody>
                        {visibleApplications.map((app, index) => {
                            const docStatus = getGeneralDocumentsStatus(app.id);
                            const rankNumber = isPrinting ? index + 1 : startIndex + index + 1;

                            return (
                                <tr key={app.id} className="table-row-hover">
                                    <td
                                        className="col-rank"
                                        style={{
                                            fontWeight: 'bold',
                                            color: '#595959',
                                            textAlign: 'center'
                                        }}
                                    >
                                        {rankNumber}
                                    </td>

                                    <td style={{ fontWeight: '500' }}>
                                        {app.candidate.firstName} {app.candidate.lastName}
                                    </td>

                                    <td style={{ color: '#8c8c8c', fontSize: '13px' }}>
                                        {app.candidate.email}
                                    </td>

                                    <td style={{
                                        textAlign: 'center',
                                        fontWeight: 'bold',
                                        color: '#1890ff',
                                        fontSize: '15px'
                                    }}>
                                        {app.points ?? 0} pkt
                                    </td>

                                    <td style={{ textAlign: 'center' }}>
                                        <span
                                            style={{
                                                display: 'inline-block',
                                                padding: '4px 12px',
                                                borderRadius: '20px',
                                                fontSize: '12px',
                                                fontWeight: '600',
                                                ...getDocStatusStyle(docStatus)
                                            }}
                                        >
                                            {docStatus === "Dostarczone"
                                                ? "Dostarczone"
                                                : "Niedostarczone"}
                                        </span>
                                    </td>

                                    <td className="col-status" style={{ textAlign: 'center' }}>
                                        <span
                                            style={{
                                                display: 'inline-block',
                                                padding: '4px 12px',
                                                borderRadius: '20px',
                                                fontSize: '12px',
                                                fontWeight: '600',
                                                ...getStatusStyle(
                                                    app.status?.toUpperCase() || "ZŁOŻONA"
                                                )
                                            }}
                                        >
                                            {app.status}
                                        </span>
                                    </td>

                                    <td
                                        className="col-actions"
                                        style={{ textAlign: 'center' }}
                                    >
                                        <button
                                            className="details-button"
                                            onClick={() => setSelectedApp(app)}
                                        >
                                            Szczegóły
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}

                        {visibleApplications.length === 0 && (
                            <tr>
                                <td
                                    colSpan="7"
                                    style={{
                                        textAlign: 'center',
                                        padding: '20px',
                                        color: '#999'
                                    }}
                                >
                                    {getEmptyTableMessage()}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>

                {/* Pasek paginacji widoczny tylko gdy stron jest więcej niż 1 i nie trwa drukowanie */}
                {totalPages > 1 && (
                    <div className="no-print" style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '16px 20px',
                        borderTop: '1px solid #f0f0f0',
                        flexWrap: 'wrap',
                        gap: '10px'
                    }}>
                        <span style={{ color: '#8c8c8c', fontSize: '13px' }}>
                            Strona <strong>{safeCurrentPage}</strong> z <strong>{totalPages}</strong> (po {ITEMS_PER_PAGE} na stronę)
                        </span>

                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                disabled={safeCurrentPage === 1}
                                style={{
                                    padding: '6px 14px',
                                    borderRadius: '6px',
                                    border: '1px solid #d9d9d9',
                                    backgroundColor: safeCurrentPage === 1 ? '#f5f5f5' : '#fff',
                                    color: safeCurrentPage === 1 ? '#bfbfbf' : '#262626',
                                    cursor: safeCurrentPage === 1 ? 'not-allowed' : 'pointer',
                                    fontWeight: '500'
                                }}
                            >
                                ← Poprzednia
                            </button>

                            <button
                                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                disabled={safeCurrentPage === totalPages}
                                style={{
                                    padding: '6px 14px',
                                    borderRadius: '6px',
                                    border: '1px solid #d9d9d9',
                                    backgroundColor: safeCurrentPage === totalPages ? '#f5f5f5' : '#fff',
                                    color: safeCurrentPage === totalPages ? '#bfbfbf' : '#262626',
                                    cursor: safeCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                                    fontWeight: '500'
                                }}
                            >
                                Następna →
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {selectedApp && (
                <div className="no-print" style={{
                    position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
                    backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 2000
                }}>
                    <div style={{
                        backgroundColor: '#fff', padding: '30px', borderRadius: '12px', width: '90%', maxWidth: '800px',
                        maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 4px 20px rgba(0,0,0,0.15)', boxSizing: 'border-box'
                    }}>
                        {/* Nagłówek modala */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #f0f0f0', paddingBottom: '15px', marginBottom: '20px' }}>
                            <h2 style={{ margin: 0, color: '#333' }}>📋 {selectedApp.candidate.firstName} {selectedApp.candidate.lastName}</h2>
                            <button
                                onClick={() => setSelectedApp(null)}
                                style={{ border: 'none', background: 'none', fontSize: '24px', cursor: 'pointer', color: '#999' }}
                            >✕</button>
                        </div>

                        {/* Dane kandydata */}
                        <div style={{ backgroundColor: '#f9f9f9', padding: '15px', borderRadius: '6px', marginBottom: '20px' }}>
                            <p style={{ margin: '5px 0' }}><strong>Imię i nazwisko:</strong> {selectedApp.candidate.firstName} {selectedApp.candidate.lastName}</p>
                            <p style={{ margin: '5px 0' }}><strong>Adres e-mail:</strong> {selectedApp.candidate.email}</p>
                            <p style={{ margin: '5px 0' }}><strong>Numer telefonu:</strong> {selectedApp.candidate.phoneNumber}</p>
                            <p style={{ margin: '5px 0' }}><strong>Status aplikacji:</strong> {selectedApp.status}</p>
                        </div>

                        <div style={{ border: '1px solid #1890ff', borderRadius: '8px', padding: '20px', backgroundColor: '#e6f7ff' }}>
                            <h4 style={{ margin: '0 0 15px 0', color: '#1890ff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                📂 Zarządzanie dokumentami
                            </h4>

                            <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: '#fff', borderRadius: '6px', overflow: 'hidden' }}>
                                <thead>
                                    <tr style={{ backgroundColor: '#fafafa', borderBottom: '1px solid #f0f0f0' }}>
                                        <th style={{ padding: '10px', textAlign: 'left', fontSize: '13px' }}>Nazwa dokumentu</th>
                                        <th style={{ padding: '10px', textAlign: 'center', fontSize: '13px', width: '200px' }}>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {documents[selectedApp.id]?.map(doc => (
                                        <tr key={doc.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                                            <td style={{ padding: '12px 10px', fontSize: '13px', fontWeight: '500' }}>{doc.documentName}</td>
                                            <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                                                <select
                                                    value={doc.status || "Niedostarczone"}
                                                    onChange={(e) => handleDocumentStatusChange(selectedApp.id, doc.id, e.target.value)}
                                                    style={{
                                                        padding: '6px',
                                                        borderRadius: '4px',
                                                        fontWeight: '600',
                                                        border: '1px solid #d9d9d9',
                                                        backgroundColor: doc.status === 'Dostarczone' ? '#f6ffed' : '#fff1f0',
                                                        color: doc.status === 'Dostarczone' ? '#52c41a' : '#ff4d4f',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    <option value="Niedostarczone" style={{ backgroundColor: '#fff', color: '#333' }}>❌ Niedostarczone</option>
                                                    <option value="Dostarczone" style={{ backgroundColor: '#fff', color: '#333' }}>✅ Dostarczone</option>
                                                </select>
                                            </td>
                                        </tr>
                                    ))}
                                    {(!documents[selectedApp.id] || documents[selectedApp.id].length === 0) && (
                                        <tr>
                                            <td colSpan="2" style={{ padding: '15px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                                                Brak przypisanych dokumentów dla tego kandydata.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div style={{ marginTop: '25px', textAlign: 'right' }}>
                            <button
                                onClick={() => setSelectedApp(null)}
                                style={{ padding: '10px 24px', backgroundColor: '#595959', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}
                            >
                                Zamknij podgląd
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CandidatesList;