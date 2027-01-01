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



// import { useState, useEffect } from 'react';
// import { fetchAllMatches } from '../services/api';
// import MatchHighlights from '../components/MatchHighlights';

// function AboutScreen() {

//     const [matches, setMatches] = useState([]);
//     const [selectedMatch, setSelectedMatch] = useState(null);

//     useEffect(() => {
//         loadMatches();
//     }, []);

//     async function loadMatches() {
//         const data = await fetchAllMatches();
//         setMatches(data);
//     }

//     function showHighlights(match) {
//         setSelectedMatch(match);
//     }

//     return (
//         <div>

//             <h1>Select a Match</h1>

//             <div style={styles.container}>

//                 {matches.slice(0, 10).map(match => (

//                     <button
//                         key={match.batchId || match.matchId}
//                         style={styles.block}
//                         onClick={() => showHighlights(match)}
//                     >
//                         Match {match.batchId || match.matchId}
//                     </button>

//                 ))}

//             </div>

//             {selectedMatch && (
//                 <MatchHighlights match={selectedMatch} />
//             )}

//         </div>
//     );
// }

// const styles = {
//     container: {
//         display: 'flex',
//         flexWrap: 'wrap',
//         gap: '15px',
//         padding: '20px'
//     },

//     block: {
//         width: '130px',
//         height: '100px',
//         backgroundColor: 'lightgreen',
//         borderRadius: '12px',
//         border: 'none',
//         cursor: 'pointer',
//         fontWeight: 'bold',
//         overflowWrap: 'anywhere'
//     }
// };

// export default AboutScreen;

// import { useState } from 'react';

// function AboutScreen() {

//     // 1. Input fields

//     const [name, setName] = useState('');
//     const [city, setCity] = useState('');
//     const [capacity, setCapacity] = useState('');

//     // 2. Retrieve previously saved records

//     const [stadiums, setStadiums] = useState(() => {
//         return JSON.parse(localStorage.getItem('stadiums') || '[]');
//     });

//     // 3. Remember which stadium is being edited

//     const [editId, setEditId] = useState(null);

//     const [message, setMessage] = useState('');


//     // 4. Save records in browser and update screen

//     function saveRecords(records) {

//         localStorage.setItem('stadiums', JSON.stringify(records));

//         setStadiums(records);

//     }


//     // 5. INSERT AND UPDATE

//     function handleSave() {

//         if (!name || !city || !capacity) {

//             setMessage('Please fill all fields');
//             return;

//         }

//         if (editId === null) {

//             // INSERT

//             const newStadium = {
//                 id: crypto.randomUUID(),
//                 name: name,
//                 city: city,
//                 capacity: capacity
//             };

//             const updatedList = [...stadiums, newStadium];

//             saveRecords(updatedList);

//             setMessage('Saved successfully');

//         } else {

//             // UPDATE

//             const updatedList = stadiums.map(stadium => {

//                 if (stadium.id === editId) {

//                     return {
//                         id: editId,
//                         name: name,
//                         city: city,
//                         capacity: capacity
//                     };

//                 }

//                 return stadium;

//             });

//             saveRecords(updatedList);

//             setMessage('Updated successfully');

//         }

//         clearForm();

//     }


//     // 6. EDIT

//     function handleEdit(stadium) {

//         setEditId(stadium.id);

//         setName(stadium.name);

//         setCity(stadium.city);

//         setCapacity(stadium.capacity);

//     }


//     // 7. DELETE

//     function handleDelete(id) {

//         const updatedList = stadiums.filter(
//             stadium => stadium.id !== id
//         );

//         saveRecords(updatedList);

//         if (editId === id) {
//             clearForm();
//         }

//         setMessage('Deleted successfully');

//     }


//     // 8. Clear input fields

//     function clearForm() {

//         setName('');
//         setCity('');
//         setCapacity('');
//         setEditId(null);

//     }


//     // 9. FRONTEND

//     return (

//         <div style={styles.container}>

//             <h1>Stadium Management</h1>

//             <input
//                 style={styles.input}
//                 placeholder="Stadium Name"
//                 value={name}
//                 onChange={(e) => setName(e.target.value)}
//             />

//             <input
//                 style={styles.input}
//                 placeholder="City"
//                 value={city}
//                 onChange={(e) => setCity(e.target.value)}
//             />

//             <input
//                 style={styles.input}
//                 type="number"
//                 placeholder="Capacity"
//                 value={capacity}
//                 onChange={(e) => setCapacity(e.target.value)}
//             />

//             <button
//                 style={styles.button}
//                 onClick={handleSave}
//             >
//                 {editId === null ? 'Save' : 'Update'}
//             </button>

//             {editId !== null && (
//                 <button onClick={clearForm}>
//                     Cancel
//                 </button>
//             )}

//             <p>{message}</p>

//             <h2>Total Stadiums: {stadiums.length}</h2>

//             {stadiums.map(stadium => (

//                 <div key={stadium.id} style={styles.card}>

//                     <h3>{stadium.name}</h3>

//                     <p>City: {stadium.city}</p>

//                     <p>Capacity: {stadium.capacity}</p>

//                     <button
//                         style={styles.button}
//                         onClick={() => handleEdit(stadium)}
//                     >
//                         Edit
//                     </button>

//                     <button
//                         style={styles.deleteButton}
//                         onClick={() => handleDelete(stadium.id)}
//                     >
//                         Delete
//                     </button>

//                 </div>

//             ))}

//         </div>

//     );

// }


// // 10. STYLING

// const styles = {

//     container: {
//         maxWidth: '600px',
//         margin: 'auto',
//         padding: '30px',
//         paddingBottom: '120px'
//     },

//     input: {
//         display: 'block',
//         width: '100%',
//         padding: '12px',
//         boxSizing: 'border-box',
//         marginBottom: '15px',
//         borderRadius: '8px',
//         border: '1px solid gray'
//     },

//     button: {
//         backgroundColor: 'green',
//         color: 'white',
//         padding: '12px',
//         marginRight: '10px',
//         border: 'none',
//         borderRadius: '8px',
//         cursor: 'pointer'
//     },

//     deleteButton: {
//         backgroundColor: 'red',
//         color: 'white',
//         padding: '12px',
//         border: 'none',
//         borderRadius: '8px',
//         cursor: 'pointer'
//     },

//     card: {
//         backgroundColor: 'white',
//         padding: '20px',
//         marginTop: '15px',
//         borderRadius: '12px',
//         border: '1px solid lightgray'
//     }

// };

// export default AboutScreen;


import { useState } from "react";

function CountryScreen() {
    const [country, setCountry] = useState("");

    const countries = [
        "Pakistan",
        "Argentina",
        "France",
        "Portugal",
        "Brazil",
        "Germany"
    ];

    return (
        <div>
            <h2>Select a Country</h2>

            <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
            >
                <option value="">Select Country</option>

                {countries.map((item, index) => (
                    <option key={index} value={item}>
                        {item}
                    </option>
                ))}
            </select>

            {country && (
                <h3>Selected Country: {country}</h3>
            )}
        </div>
    );
}

export default CountryScreen;