// Configuração inicial da barbearia. O administrador troca tudo em Painel, Ajustes.
var PADRAO = {
  nome: 'Barbapp', whats: '', endereco: '', google: '', nota: '', avaliacoes: '', dev: 'Desenvolvido com Claude', passo: 30,
  horas: [null, ['09:00', '19:00'], ['09:00', '19:00'], ['09:00', '19:00'], ['09:00', '20:00'], ['09:00', '20:00'], ['08:00', '17:00']],
  pagamentos: ['Dinheiro', 'Pix', 'Débito', 'Crédito', 'Bolsa Estudo'],
  barbeiros: [{ id: 'b1', nome: 'Caio', esp: 'Degradê e navalhado', cor: '#6b3418', folga: 1 }, { id: 'b2', nome: 'Davi', esp: 'Barba e toalha quente', cor: '#17100e', folga: 2 }, { id: 'b3', nome: 'Lia', esp: 'Cachos e tranças', cor: '#8a2f1c', folga: 3 }],
  servicos: [{ id: 's1', nome: 'Corte', preco: 45, min: 40 }, { id: 's2', nome: 'Barba', preco: 35, min: 30 }, { id: 's3', nome: 'Sobrancelha', preco: 15, min: 10 }, { id: 's4', nome: 'Pigmentação', preco: 40, min: 30 }, { id: 's5', nome: 'Hidratação', preco: 30, min: 20 }, { id: 's6', nome: 'Corte infantil', preco: 40, min: 40 }],
  produtos: [{ id: 'p1', nome: 'Pomada matte', preco: 39, est: 12, cor: '#b3202f' }, { id: 'p2', nome: 'Óleo para barba', preco: 34, est: 3, cor: '#c9822b' }, { id: 'p3', nome: 'Shampoo 2 em 1', preco: 42, est: 8, cor: '#2f8f8b' }, { id: 'p4', nome: 'Balm hidratante', preco: 37, est: 0, cor: '#1d3b45' }, { id: 'p5', nome: 'Pente de madeira', preco: 22, est: 15, cor: '#8a5334' }]
};
