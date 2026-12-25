// // import MatchList from '../components/MatchList';

// // function AboutScreen() {

// //     return (
// //         <div>
// //             <h1>My Practice Screen</h1>

// //             {/* //<MatchList home limit={3} showEvents /> */}
// //             {/* <MatchList home limit={2} /> */}
// //             {/* <MatchList home /> */}
// //             {/* <MatchList home limit={3} /> */}
// //             {/* <MatchList page /> */}
// //             {/* <MatchList showEvents={false} /> */}
// //         </div>

// //     );
// // }

// // export default AboutScreen;

// import { useState, useEffect } from 'react';
// import { fetchAllMatches } from '../services/api';
// import MatchEvents from '../components/MatchEvents';
// import MatchHighlights from '../components/MatchHighlights';

// function AboutScreen() {
//     const [matches, setMatches] = useState([]);
//     const [status, setStatus] = useState('loading');

//     useEffect(() => {
//         async function loadMatches() {
//             try {
//                 const data = await fetchAllMatches();
//                 setMatches(data);
//                 setStatus('ready');
//             } catch (error) {
//                 console.error('Could not load matches', error);
//                 setStatus('error');
//             }
//         }

//         loadMatches();
//     }, []);

//     return (
//         <div>
//             <h1>My Practice Screen</h1>

//             {status === 'loading' && <p>Loading matches...</p>}
//             {status === 'error' && <p>Could not load matches. Please refresh the page.</p>}
//             {status === 'ready' && matches.length === 0 && <p>No saved matches yet.</p>}

//             {/* Both components use the same match from the list. */}
//             {matches.map((match, index) => (
//                 <div key={match.batchId || match.matchId}>
//                     <h2>Match {index + 1}</h2>
//                     <MatchEvents match={match} />
//                     <MatchHighlights match={match} />
//                 </div>
//             ))}
//         </div>
//     );
// }

// export default AboutScreen;



import { useState, useEffect } from 'react';
import { fetchAllMatches } from '../services/api';
import MatchHighlights from '../components/MatchHighlights';

function AboutScreen() {

    const [matches, setMatches] = useState([]);
    const [selectedMatch, setSelectedMatch] = useState(null);

    useEffect(() => {
        loadMatches();
    }, []);

    async function loadMatches() {
        const data = await fetchAllMatches();
        setMatches(data);
    }

    function showHighlights(match) {
        setSelectedMatch(match);
    }

    return (
        <div>

            <h1>Select a Match</h1>

            <div style={styles.container}>

                {matches.slice(0, 10).map(match => (

                    <button
                        key={match.batchId || match.matchId}
                        style={styles.block}
                        onClick={() => showHighlights(match)}
                    >
                        Match {match.batchId || match.matchId}
                    </button>

                ))}

            </div>

            {selectedMatch && (
                <MatchHighlights match={selectedMatch} />
            )}

        </div>
    );
}

const styles = {
    container: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '15px',
        padding: '20px'
    },

    block: {
        width: '130px',
        height: '100px',
        backgroundColor: 'lightgreen',
        borderRadius: '12px',
        border: 'none',
        cursor: 'pointer',
        fontWeight: 'bold',
        overflowWrap: 'anywhere'
    }
};

export default AboutScreen;