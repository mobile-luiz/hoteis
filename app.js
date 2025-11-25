// As variáveis globais __app_id e __firebase_config são automaticamente fornecidas pelo Canvas.
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {
    // Configurações de fallback (use seus valores reais se necessário, mas o Canvas fornece)
    apiKey: "AIzaSyA62Jy0JOPvLl-0ayqu8YIAE3TU6_3BjvM",
    authDomain: "hoteis-9948b.firebaseapp.com",
    databaseURL: "https://hoteis-9948b-default-rtdb.firebaseio.com",
    projectId: "hoteis-9948b",
    storageBucket: "hoteis-9948b.firebasestorage.app",
    messagingSenderId: "438057965850",
    appId: "1:438057965850:web:bf03e22b831bfa7d2bf4a3",
    measurementId: "G-M1G7KPJTFM"
};

// Inicializa o Firebase (usando a API 'compat' devido aos scripts carregados no HTML)
const app = firebase.initializeApp(firebaseConfig);
const auth = app.auth();
const db = app.database();

// 2. Componente Vue.js
const App = {
    data() {
        return {
            // --- Autenticação ---
            user: null,
            isLoggedIn: false,
            loginEmail: '',
            loginPassword: '',
            isLoggingIn: false,
            authError: '',

            // --- Estado do Painel ---
            currentSection: 'Dashboard', // 'Dashboard', 'Hospedes', 'Camareiras'
            currentData: 'Hospedes', // Qual lista ou formulário exibir
            dataView: true, // true = Tabela (Mostrar), false = Formulário (Cadastrar)
            isSidebarOpen: false, // ✅ NOVO: Estado da barra lateral para mobile

            // --- Dados do Hotel (Sincronizados com Firebase) ---
            hospedes: [],
            camareiras: [],

            // --- Formulários ---
            newHospede: this.getInitialHospede(),
            newCamareira: this.getInitialCamareira(),

            // --- Modal de Exclusão ---
            showDeleteModal: false,
            itemToDelete: null,
            itemTypeToDelete: null,

            // --- Feedback UI ---
            feedbackMessage: '',
            feedbackType: '' // 'success' ou 'error'
        };
    },

    computed: {
        numHospedes() {
            return this.hospedes.length;
        },
        ocupacaoPercentual() {
            // Considerando 20 quartos como total de capacidade
            const totalQuartos = 20;
            const percentage = (this.numHospedes / totalQuartos) * 100;
            return Math.min(percentage, 100); // Garante que não ultrapasse 100%
        },
        camareirasPorTurno() {
            const counts = { 'Manhã': 0, 'Tarde': 0, 'Noite': 0 };
            this.camareiras.forEach(c => {
                if (counts[c.turno] !== undefined) {
                    counts[c.turno]++;
                }
            });
            return counts;
        },
        latestHospedes() {
            // Mostra os 5 hóspedes mais recentes (últimos 5 adicionados)
            return [...this.hospedes].sort((a, b) => {
                // Se não houver timestamp (criação/edição), usa o ID
                const timeA = a.timestamp || 0;
                const timeB = b.timestamp || 0;
                return timeB - timeA; // Mais recente primeiro
            }).slice(0, 5);
        }
    },

    methods: {
        // --- NOVO: FUNÇÕES DE SIDEBAR ---
        toggleSidebar() {
            this.isSidebarOpen = !this.isSidebarOpen;
        },
        closeSidebar() {
            // Apenas fecha se estiver aberto
            if (this.isSidebarOpen) {
                this.isSidebarOpen = false;
            }
        },

        // --- AUTENTICAÇÃO ---

        async handleLogin() {
            this.isLoggingIn = true;
            this.authError = '';
            try {
                // Tenta logar com email e senha
                await auth.signInWithEmailAndPassword(this.loginEmail, this.loginPassword);
                this.loginEmail = '';
                this.loginPassword = '';
            } catch (error) {
                this.authError = this.getAuthErrorMessage(error.code);
            } finally {
                this.isLoggingIn = false;
            }
        },

        async logout() {
            try {
                await auth.signOut();
            } catch (error) {
                this.showFeedback('Erro ao sair: ' + error.message, 'error');
            }
        },

        handleAuthStateChange(user) {
            this.user = user;
            this.isLoggedIn = !!user;
            if (user) {
                this.listenForData();
            } else {
                // Limpa os dados se deslogar
                this.hospedes = [];
                this.camareiras = [];
            }
        },

        getAuthErrorMessage(errorCode) {
            switch (errorCode) {
                case 'auth/user-not-found':
                case 'auth/wrong-password':
                    return 'Credenciais inválidas. Verifique seu e-mail e senha.';
                case 'auth/invalid-email':
                    return 'O formato do e-mail é inválido.';
                default:
                    return 'Erro de autenticação desconhecido: ' + errorCode;
            }
        },

        // --- FIREBASE DATA LISTENERS ---

        listenForData() {
            // Define os ouvintes para 'Hospedes'
            // O caminho no Firebase Realtime Database é 'Hospedes'
            const hospedesRef = db.ref('Hospedes');
            hospedesRef.on('value', (snapshot) => {
                const data = snapshot.val();
                this.hospedes = this.processData(data);
            }, (error) => {
                this.showFeedback('Erro ao carregar Hóspedes: ' + error.message, 'error');
            });

            // Define os ouvintes para 'Camareiras'
            // O caminho no Firebase Realtime Database é 'Camareiras'
            const camareirasRef = db.ref('Camareiras');
            camareirasRef.on('value', (snapshot) => {
                const data = snapshot.val();
                this.camareiras = this.processData(data);
            }, (error) => {
                this.showFeedback('Erro ao carregar Camareiras: ' + error.message, 'error');
            });
        },

        processData(data) {
            if (!data) return [];
            return Object.keys(data).map(key => ({
                id: key,
                ...data[key]
            }));
        },

        // --- FORMULÁRIOS E CADASTRO (Lógica de Persistência Principal) ---

        getInitialHospede() {
            const today = new Date().toISOString().split('T')[0];
            return {
                id: null,
                nome: '',
                cpf: '',
                quarto: 1,
                checkin: today
            };
        },

        getInitialCamareira() {
            return {
                id: null,
                nome: '',
                turno: 'Manhã',
                quartoAtendido: 1,
                status: 'Ativa'
            };
        },

        resetForm(type) {
            if (type === 'Hospedes') {
                this.newHospede = this.getInitialHospede();
            } else if (type === 'Camareiras') {
                this.newCamareira = this.getInitialCamareira();
            }
            this.showFeedback('Formulário limpo e pronto para novo cadastro.', 'info');
        },

        async submitForm(type) {
            const isHospede = type === 'Hospedes';
            const item = isHospede ? this.newHospede : this.newCamareira;
            // O caminho de referência no Firebase é o mesmo nome do tipo (e.g., 'Hospedes', 'Camareiras')
            const refPath = type; 

            if (item.id) {
                // 1. Atualização
                try {
                    // Atualiza o item pelo ID no caminho da referência (e.g., Hospedes/{id})
                    await db.ref(`${refPath}/${item.id}`).update({ ...item, timestamp: Date.now() });
                    this.showFeedback(`${type} atualizado com sucesso!`, 'success');
                } catch (error) {
                    this.showFeedback(`Erro ao atualizar ${type}: ` + error.message, 'error');
                }
            } else {
                // 2. Novo Cadastro
                try {
                    // Remove o ID temporário antes de salvar
                    const { id, ...dataToSave } = item;
                    // Usa .push() para criar um novo nó com ID único
                    await db.ref(refPath).push({ ...dataToSave, timestamp: Date.now() });
                    this.showFeedback(`${type} cadastrado com sucesso!`, 'success');
                } catch (error) {
                    this.showFeedback(`Erro ao cadastrar ${type}: ` + error.message, 'error');
                }
            }

            this.resetForm(type);
            this.dataView = true; // Volta para a tabela após salvar
        },

        editItem(type, item) {
            this.currentData = type;
            this.dataView = false;
            this.currentSection = type; // Navega para a seção
            
            // Cria uma cópia profunda para evitar mutação direta
            const itemCopy = JSON.parse(JSON.stringify(item)); 
            
            if (type === 'Hospedes') {
                this.newHospede = itemCopy;
            } else if (type === 'Camareiras') {
                this.newCamareira = itemCopy;
            }
            this.showFeedback(`Editando ${type}: ${item.nome}`, 'info');
        },

        // --- EXCLUSÃO DE DADOS ---

        deleteItem(type, item) {
            this.itemToDelete = item;
            this.itemTypeToDelete = type;
            this.showDeleteModal = true;
        },

        closeModal() {
            this.showDeleteModal = false;
            this.itemToDelete = null;
            this.itemTypeToDelete = null;
        },

        async confirmDeletion() {
            if (!this.itemToDelete || !this.itemTypeToDelete) return;

            try {
                // Remove o item do Firebase (o caminho é 'Hospedes/{id}' ou 'Camareiras/{id}')
                // Nota: O itemTypeToDelete é 'Hospede' ou 'Camareira' (singular) para o nome do item.
                // O caminho no DB é 'Hospedes' ou 'Camareiras' (plural)
                const refPath = this.itemTypeToDelete === 'Hospede' ? 'Hospedes' : 'Camareiras';
                await db.ref(`${refPath}/${this.itemToDelete.id}`).remove();
                this.showFeedback(`Item (${this.itemTypeToDelete}) excluído com sucesso.`, 'success');
            } catch (error) {
                this.showFeedback(`Erro ao excluir ${this.itemTypeToDelete}: ` + error.message, 'error');
            } finally {
                this.closeModal();
            }
        },

        // --- UTILS ---

        formatDate(dateString) {
            if (!dateString) return 'N/A';
            try {
                // Converte a string 'YYYY-MM-DD' para o formato local
                const [year, month, day] = dateString.split('-');
                return `${day}/${month}/${year}`;
            } catch (e) {
                return dateString;
            }
        },

        showFeedback(message, type) {
            this.feedbackMessage = message;
            this.feedbackType = type;
            // Limpa qualquer timer anterior
            if (this._feedbackTimer) clearTimeout(this._feedbackTimer);
            
            this._feedbackTimer = setTimeout(() => {
                this.feedbackMessage = '';
                this.feedbackType = '';
                this._feedbackTimer = null;
            }, 5000); // Mensagem desaparece após 5 segundos
        }
    },

    // Executado quando o componente é montado no HTML
    mounted() {
        // Observa o estado de autenticação do Firebase para saber se o usuário está logado
        auth.onAuthStateChanged(this.handleAuthStateChange);

        // Define um usuário de teste se não houver um no banco de dados para facilitar a demonstração
        // ATENÇÃO: Em produção, você precisa de usuários reais.
        auth.signInWithEmailAndPassword("teste@hotel.com", "123456").catch(() => {
            console.log("Usuário de teste não existe, criando um novo. Use: teste@hotel.com / 123456");
            auth.createUserWithEmailAndPassword("teste@hotel.com", "123456");
        });
    }
};

Vue.createApp(App).mount('#app');