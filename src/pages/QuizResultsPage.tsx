import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpenCheck, Check, Download, FileSpreadsheet, Pencil, Plus, RefreshCw, Save, Search, Trash2, Upload, X } from 'lucide-react';
import * as XLSX from '@e965/xlsx';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { YearFolderView, YearFolderSummary } from '../components/common/YearFolderView';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import { ContactBatch, ContactGroup, DataRecord } from '../types';
import { formatDateTime, getBatchSlugFromPath, getBatchTabFromPath, getBatchYear, parseSpreadsheetFile, toUrlSlug, updateBatchPath } from '../lib/utils';

const QUIZZES = {
  'Executive Briefing': [
    '0.2 Pre-Diagnostic Assessment',
    '1.6 Checking Your Understanding',
    '2.5 Checking Your Understanding',
    '3.3 Post-Diagnostic Assessment',
  ],
  'Introductory Course': [
    '1.4 Pre-Diagnostic Assessment',
    '2.4 Checking Your Understanding',
    '3.9 Checking Your Understanding',
    '4.7 Checking Your Understanding',
    '5.6 Checking Your Understanding',
    '6.7 Checking Your Understanding',
    '7.2 Post-Diagnostic Assessment',
  ],
} as const;
type CourseTab = keyof typeof QUIZZES;
type QuizTab = CourseTab;
type QuizValues = { correct: string; wrong: string; score: string };
type Question = { number: number; sourceIdentifier: string; sourceIdentifiers?: string[]; text: string };
type UploadedResult = { name: string; email?: string; score: string; response: string; question: string };
type QuestionResult = { choices: string[]; correctAnswer: string };

const EB_PRE_DIAGNOSTIC_QUESTIONS: Question[] = [
  { number: 1, sourceIdentifier: 'Scene1_QuestionDraw21_Slide1_MultiChoice_0_0', text: 'Once an agency implements a regulation, they are no longer required to monitor it or hold ongoing reviews of its impact.' },
  { number: 2, sourceIdentifier: 'Scene1_QuestionDraw21_Slide2_MultiChoice_0_0', text: '_______________ differentiates a major regulation from a minor regulation.' },
  { number: 3, sourceIdentifier: 'Scene1_QuestionDraw21_Slide3_MultiChoice_0_0', text: 'Regulatory Impact Assessment only works on proposed regulations.' },
  { number: 4, sourceIdentifier: 'Scene1_QuestionDraw21_Slide4_MultiChoice_0_0', text: 'The NPRMS was established in support of the Marcos Administration’s 8-Point Socio-Economic Agenda, specifically the point on ______________.' },
  { number: 5, sourceIdentifier: 'Scene1_QuestionDraw21_Slide5_MultiChoice_0_0', text: 'Agencies or organizations in the __________ enact Regulatory Impact Assessment in some sectors, but this is often reliant on a few key people in select institutions.' },
  { number: 6, sourceIdentifier: 'Scene1_QuestionDraw21_Slide6_MultiChoice_0_0', text: 'If an agency intends to formulate a minor regulation, they are exempted from submitting a Regulatory Notification Form to ARTA.' },
  { number: 7, sourceIdentifier: 'Scene1_QuestionDraw21_Slide7_MultiChoice_0_0', text: 'March 7 of each year is the deadline for submission of the Annual Regulatory Plan (ARP).' },
  { number: 8, sourceIdentifier: 'Scene1_QuestionDraw21_Slide8_MultiChoice_0_0', text: 'Prior to the passage of RA 11032, there was no overseeing body to assess the impact of regulations being formulated or amended by government agencies.' },
  { number: 9, sourceIdentifier: 'Scene1_QuestionDraw21_Slide9_MultiChoice_0_0', text: 'In the Pre-Rule stage, agencies shall conduct a Preliminary Impact Assessment and submit the _______________.' },
  { number: 10, sourceIdentifier: 'Scene1_QuestionDraw21_Slide10_MultiChoice_0_0', text: 'Regulations that involve stages of life or life events are categorized as __________.' },
  { number: 11, sourceIdentifier: 'Scene1_QuestionDraw21_Slide11_MultiChoice_0_0', text: 'All proposed regulations undergo a full-blown Regulatory Impact Assessment, with the same degree of analysis regardless of perceived impact.' },
  { number: 12, sourceIdentifier: 'Scene1_QuestionDraw21_Slide12_MultiChoice_0_0', text: 'The ___________ stage in the regulatory life cycle allows stakeholders to view forthcoming regulatory actions and address potential conflicts.' },
  { number: 13, sourceIdentifier: 'Scene1_QuestionDraw21_Slide13_MultiChoice_0_0', text: 'In the ___________, ARTA will issue a rating for the Regulatory Impact Statement submitted by the agency based on the results of its review and consultation with the stakeholders.' },
  { number: 14, sourceIdentifier: 'Scene1_QuestionDraw21_Slide14_MultiChoice_0_0', text: 'In the Regulatory Notification Form, Section C: Consultations Conducted requires you to write down the specific date when the stakeholder consultation was held, or will be held.' },
  { number: 15, sourceIdentifier: 'Scene1_QuestionDraw21_Slide15_MultiChoice_0_0', text: 'Imposing formal rules and regulations that will incur penalties and sanctions for non-compliance refers to the __________ policy option.' },
];

const EB_PRE_DIAGNOSTIC_RESULTS: Record<number, QuestionResult> = {
  1: { choices: ['False', 'True'], correctAnswer: 'False' },
  2: { choices: ['The Major Rule', 'The Standardized Rule', 'The Proportionality Rule', 'The Parameter Rule'], correctAnswer: 'The Proportionality Rule' },
  3: { choices: ['False', 'True'], correctAnswer: 'False' },
  4: { choices: ['Social Services', 'Sound Fiscal Management', 'Health Care', 'Bureaucratic Efficiency'], correctAnswer: 'Health Care' },
  5: { choices: ['Enabled Stage', 'Starter Stage', 'Practiced Stage', 'Embedded Stage'], correctAnswer: 'Practiced Stage' },
  6: { choices: ['False', 'True'], correctAnswer: 'False' },
  7: { choices: ['False', 'True'], correctAnswer: 'True' },
  8: { choices: ['False', 'True'], correctAnswer: 'True' },
  9: { choices: ['Preliminary Impact Statement', 'Regulatory Impact Statement', 'Ex-Post Review', 'Regulatory Notification Form'], correctAnswer: 'Preliminary Impact Statement' },
  10: { choices: ['Trading Transactions', 'Business Transactions', 'Non-Business Transactions', 'Regulatory Transactions'], correctAnswer: 'Non-Business Transactions' },
  11: { choices: ['False', 'True'], correctAnswer: 'False' },
  12: { choices: ['Development of Regulations', 'Forward Planning', 'Implementation of Regulations', 'Monitoring, Evaluation, and Ex-Post Review'], correctAnswer: 'Forward Planning' },
  13: { choices: ['Interim Rule stage', 'Pre-Rule stage', 'Proposed Rule stage', 'Final Rule stage'], correctAnswer: 'Interim Rule stage' },
  14: { choices: ['False', 'True'], correctAnswer: 'False' },
  15: { choices: ['Self-Regulation', 'Incentives/Subsidies', 'Do-Nothing/Status Quo', 'Command & Control'], correctAnswer: 'Do-Nothing/Status Quo' },
};

const INTRO_PRE_DIAGNOSTIC_QUESTIONS = [
  'When a problem is being analyzed, which information is gathered?',
  'Regulations cover rules and regulations from national, local government agencies, including those formulated by Congress.',
  'Which of the following is subjected to RIA?',
  'An Objectives Tree is a visual display of cause-effect relationships.',
  'Both the Problem Tree and the Objectives Tree can be an effective way to communicate the results of the analysis to concerned policymakers.',
  'Policy alternatives are directed towards addressing issues relating to market and government failures.',
  'Which of the following types of policy instruments would NOT qualify as a potential policy alternative to address a policy problem?',
  'Individuals, groups, or organizations whose interests are affected by the policy issue or those whose activities strongly affect the policy issue are collectively referred to as ________.',
  'The Power-interest Analysis Matrix can provide you with a comprehensive list of stakeholders and can help in identifying key or important stakeholders whose benefits and costs count by examining their specific interests and sources of power.',
  'Status quo policy means that government continues to do nothing about a policy issue.',
  'Benefit-Cost Analysis (BCA) is a policy assessment method that quantifies in monetary terms the value of all consequences of a policy to all members of society.',
  'This is the concept used to measure community-wide benefits minus the community-wide costs of a policy alternative.',
  'The issue of "who counts" in a BCA is known as the issue of ________.',
  'This is the procedure for translating projected costs and benefits from their monetary values in the future into their equivalent values in the present.',
  'Sensitivity analysis is a method used in BCA to determine whether a policy recommendation is sensitive to social and political conditions.',
].map((text, index) => ({ number: index + 1, sourceIdentifier: `Scene1_QuestionDraw21_Slide${index + 1}_MultiChoice_0_0`, text }));

const INTRO_PRE_DIAGNOSTIC_RESULTS: Record<number, QuestionResult> = {
  1: { choices: ['Problem, causes, effects', 'Objectives of proposed solution', 'Proposed solution', 'All of the above'], correctAnswer: 'All of the above' },
  2: { choices: ['True', 'False'], correctAnswer: 'False' },
  3: { choices: ['Programs, Projects, and activities of government', 'Laws proposed by Congress', 'Taxation measures', 'None of the above'], correctAnswer: 'None of the above' },
  4: { choices: ['True', 'False'], correctAnswer: 'False' },
  5: { choices: ['True', 'False'], correctAnswer: 'True' },
  6: { choices: ['True', 'False'], correctAnswer: 'True' },
  7: { choices: ['Non-regulatory policy', 'Procedural policy', 'Indirect non-monetary policy', 'None of the above'], correctAnswer: 'None of the above' },
  8: { choices: ['Experts', 'Process owners', 'Stakeholders', 'Change agents'], correctAnswer: 'Stakeholders' },
  9: { choices: ['True', 'False'], correctAnswer: 'True' },
  10: { choices: ['True', 'False'], correctAnswer: 'False' },
  11: { choices: ['True', 'False'], correctAnswer: 'True' },
  12: { choices: ['Net Cost', 'Net Social Benefit', 'Net Present Value', 'Net Revenues'], correctAnswer: 'Net Social Benefit' },
  13: { choices: ['Salience', 'Accountability', 'Standing', 'Stakeholder mapping'], correctAnswer: 'Standing' },
  14: { choices: ['Compounding', 'Trend estimation', 'Weighted Moving Average', 'Trend estimation'], correctAnswer: 'Trend estimation' },
  15: { choices: ['True', 'False'], correctAnswer: 'False' },
};

const EB_CHECKING_UNDERSTANDING_QUESTIONS: Question[] = [
  { number: 1, sourceIdentifier: 'Scene2_QuestionDraw01_Slide1_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide1_MultiChoice_0_0'], text: 'Regulatory Management System is a set of policies, institutions, processes, and tools that governments use to develop, implement, and enforce regulations.' },
  { number: 2, sourceIdentifier: 'Scene2_QuestionDraw01_Slide2_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide2_MultiChoice_0_0'], text: 'The four (4) RMS stages are: Starter, Enabled, Practiced, and Embedded.' },
  { number: 3, sourceIdentifier: 'Scene2_QuestionDraw01_Slide3_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide3_MultiChoice_0_0'], text: 'The stage-based elements of the National Policy on Regulatory Management System (NPRMS) are Forward Planning, Development, Implementation, and Monitoring, Evaluation and Ex-Post Review.' },
  { number: 4, sourceIdentifier: 'Scene2_QuestionDraw01_Slide4_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide4_MultiChoice_0_0'], text: 'February 7 of each year is the deadline for submission of the Annual Regulatory Plan (ARP).' },
  { number: 5, sourceIdentifier: 'Scene2_QuestionDraw01_Slide5_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide5_MultiChoice_0_0'], text: 'Regulatory Tools are use of sunset provisions, Standard Cost Modeling, and Regulatory Impact Assessment.' },
  { number: 6, sourceIdentifier: 'Scene2_QuestionDraw01_Slide6_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide6_MultiChoice_0_0'], text: "Minor Regulation is a classification of regulation that meets ARTA's Proportionality Rule and requires a full regulatory impact assessment." },
  { number: 7, sourceIdentifier: 'Scene2_QuestionDraw01_Slide7_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide7_MultiChoice_0_0'], text: 'The NPRMS shall cover all departments, bureaus, and agencies of National Government Agencies, Local Government Units, and GOCCs and other government instrumentalities covered by Section 3 of RA 11032.' },
  { number: 8, sourceIdentifier: 'Scene2_QuestionDraw01_Slide8_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide8_MultiChoice_0_0'], text: 'Taxation or other measures that are intended purely for revenue-raising purposes is not an exempted regulation under the NPRMS.' },
  { number: 9, sourceIdentifier: 'Scene2_QuestionDraw01_Slide9_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide9_MultiChoice_0_0'], text: 'Republic Act No. 11032 or the Ease of Doing Business and Efficient Government Service Delivery Act of 2018 has provided the bedrock for the establishment of a formal regulatory management system.' },
  { number: 10, sourceIdentifier: 'Scene2_QuestionDraw01_Slide10_MultiChoice_0_0', sourceIdentifiers: ['Scene3_QuestionDraw01_Slide10_MultiChoice_0_0'], text: 'Minor Regulations are regulations that have no expected significant socio-economic impacts. They do not need to undergo full Regulatory Impact Assessment.' },
];

const EB_CHECKING_UNDERSTANDING_RESULTS: Record<number, QuestionResult> = {
  1: { choices: ['True', 'False'], correctAnswer: 'True' },
  2: { choices: ['True', 'False'], correctAnswer: 'True' },
  3: { choices: ['True', 'False'], correctAnswer: 'True' },
  4: { choices: ['True', 'False'], correctAnswer: 'False' },
  5: { choices: ['True', 'False'], correctAnswer: 'True' },
  6: { choices: ['True', 'False'], correctAnswer: 'False' },
  7: { choices: ['True', 'False'], correctAnswer: 'True' },
  8: { choices: ['True', 'False'], correctAnswer: 'False' },
  9: { choices: ['True', 'False'], correctAnswer: 'True' },
  10: { choices: ['True', 'False'], correctAnswer: 'True' },
};

const makeQuestions = (scene: string, texts: string[]) => texts.map((text, index) => ({ number: index + 1, sourceIdentifier: `${scene}_QuestionDraw01_Slide${index + 1}_MultiChoice_0_0`, sourceIdentifiers: scene === 'Scene2' ? [`Scene3_QuestionDraw01_Slide${index + 1}_MultiChoice_0_0`] : undefined, text }));
const makeTrueFalseResults = (correctAnswers: string[]) => Object.fromEntries(correctAnswers.map((correctAnswer, index) => [index + 1, { choices: ['True', 'False'], correctAnswer }])) as Record<number, QuestionResult>;
const makeQuestionResults = (items: Array<{ choices: string[]; correctAnswer: string }>) => Object.fromEntries(items.map((item, index) => [index + 1, item])) as Record<number, QuestionResult>;

const EB_CHECKING_25_QUESTIONS = makeQuestions('Scene2', [
  'Proportionality Rule is a threshold that helps ARTA determine whether a proponent agency needs to conduct a RIA.',
  'RIA helps policymakers to examine the impacts and the consequences of different policy options. This enables them to understand whether a proposed regulation can achieve certain public policy objectives and thereby make the corresponding decision.',
  'The four (4) stages of Rule-Making Process in RIA are: Pre-Rule Stage, Proposed Rule Stage, Interim Rule Stage, and Final Rule Stage.',
  'RIA acts as a filter to ensure that only good regulations are added to the regulatory environment, and that those existing regulations can be reviewed to make it a more sound or a good regulation.',
  'The Non-Regulatory Approach refers to the traditional approach or command-and-control option in which penalties and sanctions are applied for non-compliance to a set of guidelines, standards or targets.',
  'The Regulatory Approach is more flexible as it aims to change or modify behavior of regulated entities through economic incentives or disincentives.',
  'Do-Nothing Approach should always be the default policy option for consideration which maintains the status quo of identified policy issues where no government intervention will be implemented.',
  'Interim Rule Stage in the formal rulemaking process where ARTA issues a rating to an agency for the Regulatory Impact Statement based on the results of its review and consultation with stakeholders.',
  'Under the Final Rule Stage, all government agencies covered under Section 3 of EODB Act must notify ARTA of every formulation, modification, or repeal of regulation.',
  'Regulatory Impact Assessment (RIA) is a systematic process that helps to ensure quality of existing and proposed government regulations.',
]);
const EB_CHECKING_25_RESULTS = makeTrueFalseResults(['True', 'True', 'True', 'True', 'False', 'False', 'True', 'True', 'False', 'True']);

const INTRO_CHECKING_39_QUESTIONS = makeQuestions('Scene2', [
  'When a problem is being analyzed, which information is gathered?',
  'Which of the following four phases do we go through in problem analysis?',
  '______ is a market condition where the sole producer enjoys exclusive control of production or provision of goods or services.',
  'What is the proposed maximum number of participants in conducting a workshop on Problem Tree analysis?',
  'A problem exists when the existing situation deviates from the _____.',
  'This is a stage of problem analysis where the policy analysts and public managers try to define the problem in a clear, understandable, and concise manner.',
  'This is a problem analysis tool that provides a mental map of the real problem and its cause-effect relationship.',
  'This is a type of market failure where substantial information about the goods and services reside either with the producers or consumers but none of them is willing to disclose it.',
  'This is a stage of problem structuring where the policy analysts and public managers gather as much data and information as possible about the problem from various stakeholders and relevant secondary sources of information.',
  'A state of condition which is characterized by "diffused worries and inchoate signs of stress".',
]);
const INTRO_CHECKING_39_RESULTS = makeQuestionResults([
  { choices: ['Problems, causes, effects', 'Proposed solution', 'Objectives of proposed solution', 'All of the above'], correctAnswer: 'All of the above' },
  { choices: ['Problem sensing, problem analogy, problem definition, problem specification', 'Problem sensing, problem search, problem definition, and problem specification', 'Problem sensing, problem search, problem metamethods, and problem definition', 'Problem sensing, problem search, problem definition, problem speculation'], correctAnswer: 'Problem sensing, problem search, problem definition, and problem specification' },
  { choices: ['Monopoly', 'Information asymmetry', 'Oligopoly', 'Externality'], correctAnswer: 'Monopoly' },
  { choices: ['10', '15', '20', '25'], correctAnswer: '25' },
  { choices: ['Realistic situation', 'Catastrophic situation', 'Desired situation', 'Undesirable situation'], correctAnswer: 'Desired situation' },
  { choices: ['Problem sensing', 'Problem searching', 'Problem definition', 'Problem specification'], correctAnswer: 'Problem specification' },
  { choices: ['Focus group discussion', "Key informant's interview", 'Problem tree analysis', 'Objective tree analysis'], correctAnswer: 'Problem tree analysis' },
  { choices: ['Monopoly', 'Information asymmetry', 'Oligopoly', 'Externality'], correctAnswer: 'Information asymmetry' },
  { choices: ['Problem sensing', 'Problem searching', 'Problem definition', 'Problem specification'], correctAnswer: 'Problem searching' },
  { choices: ['Problem', 'Issue', 'Concern', 'Crisis'], correctAnswer: 'Problem' },
]);

const INTRO_CHECKING_47_QUESTIONS = makeQuestions('Scene2', [
  'Policy alternatives are developed based on a clear understanding of the causal structure of a problem.',
  'Which of the following would not qualify as methods for identifying and specifying policy alternatives?',
  'An Objectives Tree is a visual display of cause-effect relationships.',
  'An Objectives Tree is simply about translating negative statements into positive statements.',
  'Policy alternatives are directed towards addressing issues relating to market and government failures.',
  'This type of error is committed when an analyst provides solutions to the wrong problem.',
  'The quality of the Objectives Tree depends largely on the quality of the Problem Tree.',
  'Status quo policy means that the government continues to do nothing about a policy issue.',
  'Which of the following types of policy instruments would NOT qualify as a potential policy alternative to address a policy problem?',
  'Both the Problem Tree and the Objectives Tree can be an effective way to communicate the results of the analysis to concerned policymakers.',
]);
const INTRO_CHECKING_47_RESULTS = makeQuestionResults([
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Brainstorming', 'Comparison of real-world experiences', 'Literature Review', 'Forecasting'], correctAnswer: 'Forecasting' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Type 1 error', 'Type 2 error', 'An Error of the third kind', 'Selection bias'], correctAnswer: 'An Error of the third kind' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['Non-regulatory policy', 'Procedural policy', 'Indirect non-monetary policy', 'None of the above'], correctAnswer: 'None of the above' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
]);

const INTRO_CHECKING_56_QUESTIONS = makeQuestions('Scene2', [
  'These are individuals, groups, or organizations whose interests are affected by the policy issue or those whose activities strongly affect the policy issues.',
  'These are stakeholders who have a high level of interest but low level of power.',
  'Stakeholders are individuals or groups who depend on the organization to fulfill their own goals and on whom, in turn, the organization depends.',
  'Deciding who should be involved, how and when in doing stakeholder analysis is a key strategic choice.',
  'These are stakeholders who have high levels of interest and power.',
  'Stakeholder analyses are not necessary in a policy, plan, or strategy change exercises.',
  'The Power-versus-Interest Grid can be used to ____________.',
  'Stakeholder analysis is defined as "an organized approach to understanding a system and assessing the impact of changes to that system, by means of identifying stakeholders and assessing their relationships and their respective interests in, or influence on, that system."',
  'The Power-Interest Analysis Matrix can provide you with a comprehensive list of stakeholders and can help in identifying key or important stakeholders whose benefits and costs count by examining their specific interests and sources of power.',
  'Having known the categories of stakeholders with the use of Power-versus-Interest Grid, which of the following suggested strategies should be implemented to engage a context-setter (i.e. stakeholders with high level of power but with little or no interest)?',
]);
const INTRO_CHECKING_56_RESULTS = makeQuestionResults([
  { choices: ['Experts', 'Process owners', 'Stakeholders', 'Change agents'], correctAnswer: 'Stakeholders' },
  { choices: ['Crowd', 'Context Setters', 'False', 'Players'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Crowd', 'Context Setters', 'Subjects', 'False'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ["Help determine which players' interests and power bases must be taken into account in order to address the problem or issue at hand", 'Help highlight coalitions to be encouraged or discouraged, what behavior should be fostered and whose "buy-in"', 'All of the above'], correctAnswer: 'All of the above' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Inform via general communications (e.g. newsletters, websites, etc.)', 'Try to increase level of interest by engaging and consulting on interest area', 'Keep informed and consult on interest area', 'Make use of interest through involvement in low-risk areas'], correctAnswer: 'Try to increase level of interest by engaging and consulting on interest area' },
]);

const INTRO_CHECKING_67_QUESTIONS = makeQuestions('Scene2', [
  'BCA is a policy assessment method that quantifies in monetary terms the value of all consequences of a policy to all members of society.',
  'This is the concept used to measure community-wide benefits minus the community-wide costs of a policy alternative.',
  'BCA attempts to ascertain whether a new policy or program is more allocatively efficient than the existing policy.',
  'BCA is a description of how political and bureaucratic decision-makers actually make decisions.',
  'The issue of "who counts" in a BCA is known as the issue of ________.',
  'This is the procedure for translating projected costs and benefits from their monetary values in the future into their equivalent values in the present.',
  'This concept measures the value of what society must forgo to use its resource as inputs to implement a policy.',
  'The basic decision-rule for accepting (or recommending) a policy or project is that its benefits outweigh its costs.',
  "When observed prices fail to reflect a good's social value accurately, analysts use this measure to account for all relevant effects in the market.",
  'Sensitivity analysis is a method used in BCA to determine whether a policy recommendation is sensitive to social and political conditions.',
]);
const INTRO_CHECKING_67_RESULTS = makeQuestionResults([
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Net Cost', 'Net Social Benefit', 'Net Present Value', 'Net Revenues'], correctAnswer: 'Net Social Benefit' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['Salience', 'Accountability', 'Standing', 'Stakeholder mapping'], correctAnswer: 'Standing' },
  { choices: ['Compounding', 'Trend estimation', 'Weighted Moving Average', 'Discounting'], correctAnswer: 'Discounting' },
  { choices: ['Willingness-to-pay', 'Sunk Cost', 'Opportunity Cost', 'Deadweight loss'], correctAnswer: 'Opportunity Cost' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Realized prices', 'Non-market prices', 'Shadow prices', 'Market prices'], correctAnswer: 'Shadow prices' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
]);

const INTRO_POST_72_QUESTIONS = EB_PRE_DIAGNOSTIC_QUESTIONS.map((question, index) => ({ ...question, text: [
  'When a problem is being analyzed, which information is gathered?',
  'Regulations cover rules and regulations from national, local government agencies, including those formulated by Congress.',
  'Which of the following is subjected to RIA?',
  'An Objectives Tree is a visual display of cause-effect relationships.',
  'Both the Problem Tree and the Objectives Tree can be an effective way to communicate the results of the analysis to concerned policymakers.',
  'Policy alternatives are directed towards addressing issues relating to market and government failures.',
  'Which of the following types of policy instruments would NOT qualify as a potential policy alternative to address a policy problem?',
  'Individuals, groups, or organizations whose interests are affected by the policy issue or those whose activities strongly affect the policy issue are collectively referred to as ________.',
  'The Power-interest Analysis Matrix can provide you with a comprehensive list of stakeholders and can help in identifying key or important stakeholders whose benefits and costs count by examining their specific interests and sources of power.',
  'Status quo policy means that government continues to do nothing about a policy issue.',
  'Benefit-Cost Analysis (BCA) is a policy assessment method that quantifies in monetary terms the value of all consequences of a policy to all members of society.',
  'This is the concept used to measure community-wide benefits minus the community-wide costs of a policy alternative.',
  'The issue of "who counts" in a BCA is known as the issue of ________.',
  'This is the procedure for translating projected costs and benefits from their monetary values in the future into their equivalent values in the present.',
  'Sensitivity analysis is a method used in BCA to determine whether a policy recommendation is sensitive to social and political conditions.',
][index] }));
const INTRO_POST_72_RESULTS = makeQuestionResults([
  { choices: ['Problem, causes, effects', 'Objectives of proposed solution', 'Proposed solution', 'All of the above'], correctAnswer: 'All of the above' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['Programs, Projects, and activities of government', 'Laws proposed by Congress', 'Taxation measures', 'None of the above'], correctAnswer: 'None of the above' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Non-regulatory policy', 'Procedural policy', 'Indirect non-monetary policy', 'None of the above'], correctAnswer: 'None of the above' },
  { choices: ['Experts', 'Process owners', 'Stakeholders', 'Change agents'], correctAnswer: 'Stakeholders' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
  { choices: ['True', 'False'], correctAnswer: 'True' },
  { choices: ['Net Cost', 'Net Social Benefit', 'Net Present Value', 'Net Revenues'], correctAnswer: 'Net Social Benefit' },
  { choices: ['Salience', 'Accountability', 'Standing', 'Stakeholder mapping'], correctAnswer: 'Standing' },
  { choices: ['Compounding', 'Trend estimation', 'Weighted Moving Average', 'Discounting'], correctAnswer: 'Discounting' },
  { choices: ['True', 'False'], correctAnswer: 'False' },
]);

const INTRO_CHECKING_24_QUESTIONS = makeQuestions('Scene2', [
  'Regulations are government rules that require mandatory compliance to enhance the public welfare and the competitiveness of the business sector.',
  'Regulations cover rules and regulations from national and local government agencies, including those formulated by Congress.',
  'Conducting RIA is a purely technical exercise.',
  'Which of the following is subjected to RIA?',
  'The proportionality rule pertains to a threshold that helps ARTA determine whether a proponent agency needs to conduct RIA.',
  'Coherence is one of the good regulatory principles espoused by the Philippine Government.',
  'One of the benefits of RIA is that it helps policymakers improve regulatory governance.',
  'Subjecting ordinances proposed by LGUs to the RIA process is an important step to improving the local business environment.',
  'ARTA is mandated by RA 11032 to monitor and ensure compliance with the national policy on anti-red tape and ease of doing business in the country.',
  'Non-Major regulations are not required to have a Monitoring and Evaluation Plan unlike Major regulations.',
]);
const INTRO_CHECKING_24_RESULTS: Record<number, QuestionResult> = {
  1: { choices: ['True', 'False'], correctAnswer: 'True' },
  2: { choices: ['True', 'False'], correctAnswer: 'False' },
  3: { choices: ['True', 'False'], correctAnswer: 'False' },
  4: { choices: ['Programs, projects, and activities of government', 'Laws proposed by Congress', 'Taxation measures', 'None of the above'], correctAnswer: 'None of the above' },
  5: { choices: ['True', 'False'], correctAnswer: 'True' },
  6: { choices: ['True', 'False'], correctAnswer: 'True' },
  7: { choices: ['True', 'False'], correctAnswer: 'True' },
  8: { choices: ['True', 'False'], correctAnswer: 'True' },
  9: { choices: ['True', 'False'], correctAnswer: 'True' },
  10: { choices: ['True', 'False'], correctAnswer: 'False' },
};

const EB_POST_DIAGNOSTIC_QUESTIONS = EB_PRE_DIAGNOSTIC_QUESTIONS;
const EB_POST_DIAGNOSTIC_RESULTS: Record<number, QuestionResult> = {
  1: { choices: ['True', 'False'], correctAnswer: 'False' },
  2: { choices: ['The Standardized Rule', 'The Major Rule', 'The Proportionality Rule', 'The Parameter Rule'], correctAnswer: 'The Proportionality Rule' },
  3: { choices: ['True', 'False'], correctAnswer: 'False' },
  4: { choices: ['Sound Fiscal Management', 'Social Services', 'Health Care', 'Health Care'], correctAnswer: 'Health Care' },
  5: { choices: ['Starter Stage', 'Enabled Stage', 'Practiced Stage', 'Embedded Stage'], correctAnswer: 'Practiced Stage' },
  6: { choices: ['True', 'False'], correctAnswer: 'False' },
  7: { choices: ['True', 'False'], correctAnswer: 'True' },
  8: { choices: ['True', 'False'], correctAnswer: 'True' },
  9: { choices: ['Regulatory Impact Statement', 'Preliminary Impact Statement', 'Ex-Post Review', 'Regulatory Notification Form'], correctAnswer: 'Preliminary Impact Statement' },
  10: { choices: ['Business Transactions', 'Trading Transactions', 'Non-Business Transactions', 'Regulatory Transactions'], correctAnswer: 'Non-Business Transactions' },
  11: { choices: ['True', 'False'], correctAnswer: 'False' },
  12: { choices: ['Forward Planning', 'Development of Regulations', 'Implementation of Regulations', 'Monitoring, Evaluation, and Ex-Post Review'], correctAnswer: 'Forward Planning' },
  13: { choices: ['Pre-Rule stage', 'Interim Rule stage', 'Proposed Rule stage', 'Final Rule stage'], correctAnswer: 'Interim Rule stage' },
  14: { choices: ['True', 'False'], correctAnswer: 'False' },
  15: { choices: ['Incentives/Subsidies', 'Self-Regulation', 'Do-Nothing/Status Quo', 'Do-Nothing/Status Quo'], correctAnswer: 'Do-Nothing/Status Quo' },
};

const QUIZ_QUESTIONS: Record<string, Question[]> = {
  '0.2 Pre-Diagnostic Assessment': EB_PRE_DIAGNOSTIC_QUESTIONS,
  '1.4 Pre-Diagnostic Assessment': INTRO_PRE_DIAGNOSTIC_QUESTIONS,
  '1.6 Checking Your Understanding': EB_CHECKING_UNDERSTANDING_QUESTIONS,
  '2.4 Checking Your Understanding': INTRO_CHECKING_24_QUESTIONS,
  '2.5 Checking Your Understanding': EB_CHECKING_25_QUESTIONS,
  '3.3 Post-Diagnostic Assessment': EB_POST_DIAGNOSTIC_QUESTIONS,
  '3.9 Checking Your Understanding': INTRO_CHECKING_39_QUESTIONS,
  '4.7 Checking Your Understanding': INTRO_CHECKING_47_QUESTIONS,
  '5.6 Checking Your Understanding': INTRO_CHECKING_56_QUESTIONS,
  '6.7 Checking Your Understanding': INTRO_CHECKING_67_QUESTIONS,
  '7.2 Post-Diagnostic Assessment': INTRO_POST_72_QUESTIONS,
};

interface QuizBatch {
  id: string;
  name: string;
  description: string;
  sourceContactBatchId: string | null;
  results: Record<string, Record<string, QuizValues | Record<string, string> | string>>;
  updatedAt: string;
  year?: number;
}

interface ScoreBatch {
  sourceContactBatchId: string;
  scores: Record<string, Record<string, string>>;
}

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const personKey = (value: string) => compact(value);
const scoreNumber = (value: string) => {
  const match = value.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : Number.NEGATIVE_INFINITY;
};
const percentage = (count: number, total: number) => total > 0 ? `${Math.round((count / total) * 100)}%` : '0%';
const highestScoringRows = (rows: UploadedResult[]) => {
  const highestScores = new Map<string, number>();
  rows.forEach((row) => {
    const key = personKey(row.email || row.name);
    const score = scoreNumber(row.score);
    highestScores.set(key, Math.max(highestScores.get(key) ?? Number.NEGATIVE_INFINITY, score));
  });
  return rows.filter((row) => scoreNumber(row.score) === highestScores.get(personKey(row.email || row.name)));
};
const getCustomField = (record: DataRecord, aliases: string[]) => {
  const fields = record.customFields || {};
  const normalizedFields = new Map(Object.entries(fields).map(([key, value]) => [compact(key), String(value || '').trim()]));
  return aliases.map((alias) => normalizedFields.get(compact(alias))).find(Boolean) || '';
};
const isPlaceholderName = (name: string) => /^imported record\s*\d+$/i.test(name.trim());
const getName = (record: DataRecord) => {
  const importedName = getCustomField(record, ['namegivennamesmiddleinitiallastname', 'fullname', 'contactname', 'respondent', 'name']);
  return (importedName && !isPlaceholderName(importedName) ? importedName : '') || (!isPlaceholderName(record.name || '') ? record.name : '') || 'Unnamed person';
};
const getEmail = (record: DataRecord) => {
  const value = getCustomField(record, ['emailaddress', 'email']) || record.email || '';
  return value.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i)?.[0] || '-';
};

export const QuizResultsPage: React.FC = () => {
  const { success, error } = useToast();
  const [contactBatches, setContactBatches] = useState<ContactBatch[]>([]);
  const [availableContactBatches, setAvailableContactBatches] = useState<ContactBatch[]>([]);
  const [quizBatches, setQuizBatches] = useState<QuizBatch[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [scoreBatches, setScoreBatches] = useState<ScoreBatch[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem('dms_selected_quiz_batch'));
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [selectedContactBatchId, setSelectedContactBatchId] = useState('');
  const [batchCreationMode, setBatchCreationMode] = useState<'contact' | 'manual'>('contact');
  const [manualBatchName, setManualBatchName] = useState('');
  const [manualBatchDescription, setManualBatchDescription] = useState('');
  const [activeTab, setActiveTab] = useState<QuizTab>('Executive Briefing');
  const [showDelete, setShowDelete] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<CourseTab>('Executive Briefing');
  const [selectedQuiz, setSelectedQuiz] = useState(() => sessionStorage.getItem('dms_last_quiz') || '0.2 Pre-Diagnostic Assessment');
  const [showQuestionResults, setShowQuestionResults] = useState(false);
  const [showAverageScores, setShowAverageScores] = useState(false);
  const [participantSearch, setParticipantSearch] = useState('');
  const [uploadedResultsByQuiz, setUploadedResultsByQuiz] = useState<Record<string, UploadedResult[]>>({});
  const [uploadName, setUploadName] = useState('');
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingMoodle, setIsSyncingMoodle] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');

  useEffect(() => {
    api.getBatches().then(setContactBatches).catch(() => setContactBatches([]));
    api.getQuizBatches().then((items) => setQuizBatches(items as QuizBatch[])).catch(() => setQuizBatches([]));
    api.getScoreBatches().then((items) => setScoreBatches(items as ScoreBatch[])).catch(() => setScoreBatches([]));
  }, []);

  useEffect(() => {
    setAvailableContactBatches(contactBatches.filter(
      (batch) => !quizBatches.some((quizBatch) => quizBatch.sourceContactBatchId === batch.id),
    ));
  }, [contactBatches, quizBatches]);

  useEffect(() => {
    if (selectedId) localStorage.setItem('dms_selected_quiz_batch', selectedId);
  }, [selectedId]);

  useEffect(() => {
    const restoreBatchFromPath = () => {
      const slug = getBatchSlugFromPath('/prism/quiz-results');
      if (!slug) {
        setSelectedId(null);
        localStorage.removeItem('dms_selected_quiz_batch');
        return;
      }
      const batch = quizBatches.find((item) => toUrlSlug(item.name) === slug);
      setSelectedId(batch?.id || null);
      if (batch) {
        localStorage.setItem('dms_selected_quiz_batch', batch.id);
        const tabSlug = getBatchTabFromPath('/prism/quiz-results');
        if (tabSlug === 'average-scores') {
          setShowQuestionResults(false);
          setShowAverageScores(true);
        } else {
          const course = (Object.keys(QUIZZES) as CourseTab[]).find((tab) => toUrlSlug(tab) === tabSlug) || 'Executive Briefing';
          setActiveTab(course);
          setSelectedCourse(course);
          setSelectedQuiz(QUIZZES[course][0]);
          sessionStorage.setItem('dms_last_quiz', QUIZZES[course][0]);
          setShowQuestionResults(false);
          setShowAverageScores(false);
        }
      }
    };
    const slug = getBatchSlugFromPath('/prism/quiz-results');
    if (slug) {
      restoreBatchFromPath();
    } else {
      const rememberedBatch = quizBatches.find((batch) => batch.id === selectedId);
      if (rememberedBatch) updateBatchPath('/prism/quiz-results', rememberedBatch.name, showAverageScores ? 'Average scores' : activeTab, true);
    }
    window.addEventListener('popstate', restoreBatchFromPath);
    return () => window.removeEventListener('popstate', restoreBatchFromPath);
  }, [quizBatches]);

  const selectedBatch = quizBatches.find((batch) => batch.id === selectedId);
  const linkedBatch = selectedBatch && contactBatches.find((batch) => batch.id === selectedBatch.sourceContactBatchId);
  const linkedScoreBatch = selectedBatch && scoreBatches.find((batch) => batch.sourceContactBatchId === selectedBatch.sourceContactBatchId);
  const linkedQuizName = linkedBatch ? `${linkedBatch.name} Quiz Results` : selectedBatch?.name || '';
  useEffect(() => {
    if (!selectedBatch || !linkedBatch || selectedBatch.name === linkedQuizName) return;
    const updatedBatch = { ...selectedBatch, name: linkedQuizName, updatedAt: new Date().toISOString() };
    updateBatchPath('/prism/quiz-results', linkedQuizName, showAverageScores ? 'Average scores' : activeTab, true);
    setQuizBatches((current) => current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch));
    void api.saveQuizBatch(updatedBatch);
  }, [linkedBatch, linkedQuizName, selectedBatch]);
  const records = Array.from(new Map([
    ...(linkedBatch?.records || []),
    ...(linkedBatch?.groups || []).flatMap((group: ContactGroup) => group.records),
  ].map((record) => [record.id, record])).values());
  const recordGroups = new Map<string, string[]>();
  (linkedBatch?.groups || []).forEach((group: ContactGroup) => {
    group.records.forEach((record) => {
      recordGroups.set(record.id, [...(recordGroups.get(record.id) || []), group.name]);
    });
  });
  const getGroup = (record: DataRecord) => recordGroups.get(record.id)?.join(', ') || (linkedBatch ? 'Ungrouped' : '-');
  const uploadedResults = uploadedResultsByQuiz[selectedQuiz] || [];
  const questions = QUIZ_QUESTIONS[selectedQuiz] || [];
  const questionResults = selectedQuiz === '0.2 Pre-Diagnostic Assessment' ? EB_PRE_DIAGNOSTIC_RESULTS : selectedQuiz === '1.4 Pre-Diagnostic Assessment' ? INTRO_PRE_DIAGNOSTIC_RESULTS : selectedQuiz === '1.6 Checking Your Understanding' ? EB_CHECKING_UNDERSTANDING_RESULTS : selectedQuiz === '2.4 Checking Your Understanding' ? INTRO_CHECKING_24_RESULTS : selectedQuiz === '2.5 Checking Your Understanding' ? EB_CHECKING_25_RESULTS : selectedQuiz === '3.3 Post-Diagnostic Assessment' ? EB_POST_DIAGNOSTIC_RESULTS : selectedQuiz === '3.9 Checking Your Understanding' ? INTRO_CHECKING_39_RESULTS : selectedQuiz === '4.7 Checking Your Understanding' ? INTRO_CHECKING_47_RESULTS : selectedQuiz === '5.6 Checking Your Understanding' ? INTRO_CHECKING_56_RESULTS : selectedQuiz === '6.7 Checking Your Understanding' ? INTRO_CHECKING_67_RESULTS : INTRO_POST_72_RESULTS;
  const isAssessmentQuiz = questions.length > 0;
  const scoreKeyByQuiz: Record<string, string> = {
    '0.2 Pre-Diagnostic Assessment': 'EB:Pre Test',
    '1.6 Checking Your Understanding': 'EB:Mod 1',
    '2.5 Checking Your Understanding': 'EB:Mod 2',
    '3.3 Post-Diagnostic Assessment': 'EB:Post Test',
    '1.4 Pre-Diagnostic Assessment': 'Intro Course:Pre Test',
    '2.4 Checking Your Understanding': 'Intro Course:Mod 2',
    '3.9 Checking Your Understanding': 'Intro Course:Mod 3',
    '4.7 Checking Your Understanding': 'Intro Course:Mod 4',
    '5.6 Checking Your Understanding': 'Intro Course:Mod 5',
    '6.7 Checking Your Understanding': 'Intro Course:Mod 6',
    '7.2 Post-Diagnostic Assessment': 'Intro Course:Post Test',
  };
  const getScoreBatchValue = (recordId: string, quizName = selectedQuiz) => linkedScoreBatch?.scores?.[recordId]?.[scoreKeyByQuiz[quizName]] || '';
  const isContactLinkedBatch = Boolean(selectedBatch?.sourceContactBatchId);
  const selectQuiz = (quiz: string) => {
    setSelectedQuiz(quiz);
    sessionStorage.setItem('dms_last_quiz', quiz);
  };
  const selectBatch = (batchId: string, batchName?: string) => {
    setSelectedId(batchId);
    localStorage.setItem('dms_selected_quiz_batch', batchId);
    setActiveTab('Executive Briefing');
    setSelectedCourse('Executive Briefing');
    setSelectedQuiz(QUIZZES['Executive Briefing'][0]);
    setShowQuestionResults(false);
    setShowAverageScores(false);
    const name = batchName || quizBatches.find((batch) => batch.id === batchId)?.name;
    if (name) updateBatchPath('/prism/quiz-results', name, 'Executive Briefing');
  };
  const resultKey = (question: Pick<Question, 'sourceIdentifier'>, quizName = selectedQuiz) => `${quizName}::${question.sourceIdentifier}`;
  const mergeUploadedResults = (rows: UploadedResult[], quizName = selectedQuiz, targetBatch = selectedBatch) => {
    const participantIds = new Map<string, string>();
    Object.entries(targetBatch?.results || {}).forEach(([recordId, result]) => {
      const storedResult = result as Record<string, QuizValues | Record<string, string> | string>;
      const name = storedResult.__name;
      const email = storedResult.__email;
      if (typeof email === 'string' && email) participantIds.set(`email:${email.trim().toLowerCase()}`, recordId);
      if (typeof name === 'string' && name) participantIds.set(`name:${personKey(name)}`, recordId);
    });
    records.forEach((record) => {
      const email = getEmail(record).trim().toLowerCase();
      const nameKey = `name:${personKey(getName(record))}`;
      if (email && email !== '-' && !participantIds.has(`email:${email}`)) participantIds.set(`email:${email}`, record.id);
      if (!participantIds.has(nameKey)) participantIds.set(nameKey, record.id);
    });
    rows.forEach((row) => {
      const key = row.email ? `email:${row.email.trim().toLowerCase()}` : `name:${personKey(row.name)}`;
      if (!participantIds.has(key)) participantIds.set(key, `uploaded-${compact(quizName)}-${personKey(row.email || row.name)}`);
    });
    const rowsByParticipant = rows.reduce<Map<string, UploadedResult[]>>((groupedRows, row) => {
      const key = row.email ? `email:${row.email.trim().toLowerCase()}` : `name:${personKey(row.name)}`;
      groupedRows.set(key, [...(groupedRows.get(key) || []), row]);
      return groupedRows;
    }, new Map());
    return Array.from(rowsByParticipant.entries()).reduce<Record<string, Record<string, QuizValues | Record<string, string> | string>>>((result, [participantKey, participantRows]) => {
      const recordId = participantIds.get(participantKey);
      const uploaded = participantRows[0];
      if (!recordId || !uploaded) return result;
      const previous = targetBatch?.results[recordId] || {};
      const previousQuizValues = previous[quizName];
      const previousScore = typeof previousQuizValues === 'object' && previousQuizValues !== null ? scoreNumber(String(previousQuizValues.score || '')) : Number.NEGATIVE_INFINITY;
      const uploadedScore = scoreNumber(uploaded.score);
      if (previousScore > uploadedScore) {
        const responseRows = participantRows.filter((row) => row.question);
        result[recordId] = responseRows.length
          ? {
              ...previous,
              [quizName]: previousQuizValues,
              ...Object.fromEntries(responseRows.map((row) => [resultKey({ sourceIdentifier: row.question }, quizName), row.response])),
            }
          : previous;
        return result;
      }
      const includesResponses = participantRows.some((row) => row.question);
      const preserved = Object.fromEntries(Object.entries(previous).filter(([key]) => key !== quizName && (!includesResponses || !key.startsWith(`${quizName}::`)))) as Record<string, QuizValues | Record<string, string> | string>;
      result[recordId] = {
        ...preserved,
        __name: uploaded.name,
        ...(uploaded.email ? { __email: uploaded.email.trim().toLowerCase() } : {}),
        [quizName]: { score: uploaded.score },
        ...Object.fromEntries(participantRows.filter((row) => row.question).map((row) => [resultKey({ sourceIdentifier: row.question }, quizName), row.response])),
      };
      return result;
    }, {});
  };
  const getStoredResponse = (participantResult: unknown, question: Question) => {
    if (!participantResult || typeof participantResult !== 'object') return undefined;
    const values = participantResult as Record<string, QuizValues | Record<string, string> | string>;
    const supportsLegacyKeys = selectedQuiz === '0.2 Pre-Diagnostic Assessment' || selectedQuiz === '1.6 Checking Your Understanding';
    return values[resultKey(question)] || (supportsLegacyKeys ? values[question.sourceIdentifier] : undefined);
  };
  const getStoredParticipantResult = (record: DataRecord) => {
    if (!selectedBatch) return {};
    const recordEmail = getEmail(record).trim().toLowerCase();
    const recordName = personKey(getName(record));
    const matchingEntries = Object.entries(selectedBatch.results).filter(([resultId, result]) => {
      const stored = result as Record<string, QuizValues | Record<string, string> | string>;
      const storedEmail = typeof stored.__email === 'string' ? stored.__email.trim().toLowerCase() : '';
      const storedName = typeof stored.__name === 'string' ? personKey(stored.__name) : '';
      const normalizedResultId = resultId.trim().toLowerCase();
      if (resultId === record.id) return true;
      return (recordEmail && recordEmail !== '-' && (storedEmail === recordEmail || normalizedResultId === recordEmail))
        || (recordName && (storedName === recordName || normalizedResultId === recordName || (storedName && (storedName.includes(recordName) || recordName.includes(storedName)))));
    });
    return matchingEntries.reduce<Record<string, QuizValues | Record<string, string> | string>>((merged, [, result]) => ({ ...merged, ...(result as Record<string, QuizValues | Record<string, string> | string>) }), {});
  };
  const matchesQuestion = (question: Question, value: string) => {
    const normalizedValue = compact(value).replace(/multichoice\d+$/, 'multichoice');
    return [question.sourceIdentifier, ...(question.sourceIdentifiers || [])].some((identifier) => {
      const normalizedIdentifier = compact(identifier).replace(/multichoice\d+$/, 'multichoice');
      return normalizedValue === normalizedIdentifier || normalizedValue.includes(normalizedIdentifier);
    });
  };
  const hasSavedQuizResult = (result: Record<string, QuizValues | Record<string, string> | string>) => {
    const quizValues = result[selectedQuiz];
    return (typeof quizValues === 'object' && quizValues !== null) || Object.keys(result).some((key) => key.startsWith(`${selectedQuiz}::`));
  };
  const savedRecords = selectedBatch ? Object.entries(selectedBatch.results).flatMap(([id, result]) => {
    const storedResult = result as Record<string, QuizValues | Record<string, string> | string>;
    const name = (storedResult as Record<string, unknown>).__name;
    const email = (storedResult as Record<string, unknown>).__email;
    return typeof name === 'string' && name && !isPlaceholderName(name) && hasSavedQuizResult(storedResult) ? [{ id, name, email: typeof email === 'string' ? email : '', customFields: {}, sku: '', category: 'Software', price: 0, stock: 0, status: 'Active', priority: 'Low', customer: name, tags: [], createdAt: '', updatedAt: '' } as DataRecord] : [];
  }) : [];
  const uploadedRecords = Array.from(new Map<string, UploadedResult>(uploadedResults.filter((row) => !isPlaceholderName(row.name)).map((row) => [personKey(row.name), row])).values()).map((row) => ({ id: `uploaded-${compact(selectedQuiz)}-${personKey(row.name)}`, name: row.name, email: row.email || '', customFields: {}, sku: '', category: 'Software', price: 0, stock: 0, status: 'Active', priority: 'Low', customer: row.name, tags: [], createdAt: '', updatedAt: '' } as DataRecord));
  const displayRecords = Array.from(new Map([...records, ...savedRecords, ...uploadedRecords].map((record) => [
    getEmail(record) !== '-' ? `email:${getEmail(record).trim().toLowerCase()}` : `name:${personKey(getName(record))}`,
    record,
  ])).values());
  const uniqueParticipantRecords = displayRecords;
  const allQuizzes = Object.values(QUIZZES).flat();
  const averageScores = allQuizzes.map((quiz) => {
    const scores = displayRecords.map((record) => {
      const stored = getStoredParticipantResult(record)[quiz];
      const storedScore = typeof stored === 'object' && stored !== null ? String((stored as QuizValues).score || '') : '';
      const uploadedScore = quiz === selectedQuiz ? uploadedResults.find((row) => personKey(row.name) === personKey(getName(record)))?.score || '' : '';
      const scoreBatchValue = getScoreBatchValue(record.id, quiz);
      return scoreNumber(storedScore || uploadedScore || scoreBatchValue);
    }).filter(Number.isFinite);
    const average = scores.length ? scores.reduce((total, score) => total + score, 0) / scores.length : null;
    return { quiz, average, count: scores.length };
  });
  const averageScoresByCourse = Object.entries(QUIZZES).map(([course, quizzes]) => ({
    course,
    scores: quizzes.map((quiz) => averageScores.find((item) => item.quiz === quiz)),
  }));

  const updateResult = (recordId: string, field: keyof QuizValues, value: string) => {
    if (!selectedBatch) return;
    setQuizBatches((current) => current.map((batch) => batch.id === selectedBatch.id ? {
      ...batch,
      results: {
        ...batch.results,
        [recordId]: {
          ...(batch.results[recordId] || {}),
          [activeTab]: {
            ...((batch.results[recordId]?.[activeTab] as unknown as QuizValues) || {}),
            [field]: value,
          },
        },
      },
      updatedAt: new Date().toISOString(),
    } : batch));
  };

  const handleQuizUpload = async (file: File) => {
    try {
      const { data } = await parseSpreadsheetFile(file);
      const rows = data.map((row) => {
        const fields = row.__originalFields || row;
        const get = (names: string[]) => {
          const key = Object.keys(fields).find((candidate) => names.includes(compact(candidate)));
          return key ? String(fields[key] ?? '').trim() : '';
        };
        const name = get(['name']);
        const email = get(['email', 'emailaddress']);
        const score = get(['score']);
        const response = get(['response', 'answer', 'selectedanswer', 'useranswer', 'answertext', 'responsevalue']);
        const identifierMatches = Object.keys(fields).flatMap((key) => {
          const compactKey = compact(key);
          const questionColumn = compactKey.match(/^question(\d+)$/);
          const questionIndex = questionColumn ? Number(questionColumn[1]) : -1;
          const responseKey = questionIndex >= 0 ? Object.keys(fields).find((candidate) => ['response', 'answer', 'selectedanswer', 'useranswer', 'answertext', 'responsevalue'].some((prefix) => compact(candidate) === `${prefix}${questionIndex}`)) : undefined;
          const responseValue = responseKey ? String(fields[responseKey] ?? '').trim() : response;
          const question = questions.find((candidate) => {
            const cellValue = compact(String(fields[key] ?? ''));
            return (compactKey.startsWith('question') && matchesQuestion(candidate, key)) || matchesQuestion(candidate, cellValue);
          });
          if (!question) return [];
          const headerHasIdentifier = matchesQuestion(question, compactKey);
          const mappedResponse = headerHasIdentifier && !responseKey ? String(fields[key] ?? '').trim() : responseValue;
          if (matchesQuestion(question, mappedResponse)) return [];
          return [{ name, email, score, response: mappedResponse, question: question.sourceIdentifier }];
        });
        if (identifierMatches.length) return identifierMatches;
        const wideQuestionRows = Object.keys(fields).flatMap((key) => {
          const match = compact(key).match(/^question(\d+)$/);
          const questionIndex = match ? Number(match[1]) : -1;
          const question = questions[questionIndex - 1];
          return question ? [{ name, email, score, response: String(fields[key] ?? '').trim(), question: question.sourceIdentifier }] : [];
        });
        if (wideQuestionRows.length) return wideQuestionRows;
        return [{ name, email, score, response, question: get(['question', 'questionnumber', 'sourceidentifier', 'questionid']) }];
      }).flat().filter((row) => row.name || row.score || row.response);
      if (!rows.length) throw new Error('The spreadsheet has no Name, Score, or Response rows.');
      const matchedRows = rows.filter((row) => questions.some((question) => matchesQuestion(question, row.question)));
      const mappedRows = highestScoringRows(matchedRows);
      if (!mappedRows.length) throw new Error(`No Question values matched the ${questions.length} configured source identifiers for this quiz.`);
      setUploadedResultsByQuiz((current) => ({ ...current, [selectedQuiz]: mappedRows }));
      if (selectedBatch) {
        const importedResults = mergeUploadedResults(mappedRows);
        setQuizBatches((current) => current.map((batch) => batch.id === selectedBatch.id ? {
          ...batch,
          results: { ...batch.results, ...importedResults },
          updatedAt: new Date().toISOString(),
        } : batch));
      }
      setUploadName(file.name);
      success('Quiz spreadsheet uploaded', `${mappedRows.length} participant rows were loaded and matched to ${questions.length} questions.`);
    } catch (uploadError) {
      error('Quiz upload failed', uploadError instanceof Error ? uploadError.message : 'Unable to read the spreadsheet.');
    }
  };

  const getMoodleQuizRows = async (
    courseId: number,
    quizName: string,
    quizQuestions: Question[],
    options?: {
      cachedGrades?: Array<{ id: string; name: string; email: string; courseName: string; gradeItem: string; grade: string; minimum: number; maximum: number; gradeDateSubmitted: number; gradeDateGraded: number }>;
      onChunkProgress?: (chunkIndex: number, totalChunks: number) => void;
    },
  ) => {
    const contactEmails = Array.from(new Set(records.map((record) => getEmail(record).trim().toLowerCase()).filter((email) => email && email !== '-')));
    if (!contactEmails.length) throw new Error('No contact email addresses were found in the selected contact batch.');

    const EMAIL_CHUNK_SIZE = 25;
    const emailChunks: string[][] = [];
    for (let offset = 0; offset < contactEmails.length; offset += EMAIL_CHUNK_SIZE) {
      emailChunks.push(contactEmails.slice(offset, offset + EMAIL_CHUNK_SIZE));
    }

    const gradesPromise = options?.cachedGrades
      ? Promise.resolve(options.cachedGrades)
      : api.getMoodleGrades(courseId).catch(() => []);

    const allInteractions: Array<Record<string, unknown>> = [];
    let lastError: unknown = null;
    for (let chunkIndex = 0; chunkIndex < emailChunks.length; chunkIndex += 1) {
      options?.onChunkProgress?.(chunkIndex + 1, emailChunks.length);
      try {
        const chunkData = await api.getMoodleScormInteractions(courseId, undefined, quizName, emailChunks[chunkIndex]);
        if (Array.isArray(chunkData.interactions)) {
          allInteractions.push(...chunkData.interactions);
        }
      } catch (chunkError) {
        lastError = chunkError;
      }
    }

    const moodleGrades = await gradesPromise;
    if (!allInteractions.length && !moodleGrades.length && lastError) {
      throw lastError;
    }

    const contactsByEmail = new Map<string, DataRecord>(records.map((record) => [getEmail(record).trim().toLowerCase(), record]));
    const gradesByEmail = new Map<string, string>();
    moodleGrades.forEach((grade) => {
      const email = grade.email.trim().toLowerCase();
      if (!email || !contactsByEmail.has(email) || compact(grade.gradeItem) !== compact(quizName)) return;
      const currentScore = gradesByEmail.get(email) || '';
      if (!currentScore || scoreNumber(grade.grade) > scoreNumber(currentScore)) gradesByEmail.set(email, grade.grade);
    });
    const attempts = new Map<string, { email: string; name: string; score: string; interactions: Map<string, { index: number; id?: string; response?: string; result?: string }> }>();
    allInteractions.forEach((track) => {
      const email = String(track.userEmail || '').trim().toLowerCase();
      const contact = contactsByEmail.get(email);
      if (!email || !contact) return;
      const attempt = String(track.attempt || '1');
      const attemptKey = `${email}::${attempt}`;
      const moodleName = String(track.userName || '').trim();
      const current = attempts.get(attemptKey) || { email, name: moodleName || getName(contact), score: gradesByEmail.get(email) || '', interactions: new Map() };
      const element = String(track.element || track.key || '').trim().toLowerCase();
      const value = String(track.value ?? '').trim();
      if (/(?:cmi[._])?(?:core[._])?score[._]raw$/.test(element)) current.score = value;
      const interactionMatch = element.match(/(?:^|[._/])interactions?[._/](\d+)[._/]?(.+)$/);
      if (interactionMatch) {
        const interactionKey = `${track.scoId || ''}::${interactionMatch[1]}`;
        const interaction = current.interactions.get(interactionKey) || { index: Number(interactionMatch[1]) };
        const field = interactionMatch[2].replace(/[./-]+/g, '_');
        if (field === 'id') interaction.id = value;
        if (field === 'student_response' || field === 'learner_response' || field === 'response') interaction.response = value;
        if (field === 'result') interaction.result = value;
        current.interactions.set(interactionKey, interaction);
      }
      attempts.set(attemptKey, current);
    });
    const rows: UploadedResult[] = Array.from(attempts.values()).flatMap((attempt) => Array.from(attempt.interactions.values()).flatMap((interaction) => {
      const question = quizQuestions.find((candidate) => interaction.id ? matchesQuestion(candidate, interaction.id) : false)
        || quizQuestions[interaction.index]
        || quizQuestions[interaction.index - 1];
      return question && interaction.response ? [{ name: attempt.name, email: attempt.email, score: attempt.score || (interaction.result === 'correct' ? '1' : '0'), response: interaction.response, question: question.sourceIdentifier }] : [];
    }));
    const rowsByEmail = new Set(rows.map((row) => row.email?.trim().toLowerCase()).filter(Boolean));
    gradesByEmail.forEach((score, email) => {
      if (rowsByEmail.has(email)) return;
      const contact = contactsByEmail.get(email);
      if (contact) rows.push({ name: getName(contact), email, score, response: '', question: '' });
    });
    const highestRows = highestScoringRows(rows);
    if (!highestRows.length) throw new Error('No matching Moodle SCORM interactions were found.');
    return highestRows;
  };

  const syncMoodleResults = async () => {
    if (!selectedBatch || !records.length || !isAssessmentQuiz) return;
    setIsSyncingMoodle(true);
    setSyncProgress('Current quiz');
    try {
      const courses = await api.getMoodleCourses();
      const course = courses.find((item) => compact(item.fullname).includes(compact(selectedCourse)));
      if (!course) throw new Error(`${selectedCourse} was not found in Moodle.`);
      const highestRows = await getMoodleQuizRows(course.id, selectedQuiz, questions, {
        onChunkProgress: (chunkIndex, totalChunks) => {
          if (totalChunks > 1) setSyncProgress(`Current quiz (${chunkIndex}/${totalChunks})`);
        },
      });
      const importedResults = mergeUploadedResults(highestRows);
      const batchToSave: QuizBatch = { ...selectedBatch, results: { ...selectedBatch.results, ...importedResults }, updatedAt: new Date().toISOString() };
      const persistedBatch = await api.saveQuizBatch(batchToSave) as QuizBatch;
      setQuizBatches((current) => current.map((batch) => batch.id === persistedBatch.id ? persistedBatch : batch));
      setUploadedResultsByQuiz((current) => ({ ...current, [selectedQuiz]: highestRows }));
      success('Moodle quiz results synced', `${highestRows.length} interaction rows were matched by email and saved.`);
    } catch (syncError) {
      error('Moodle quiz results were not synced', syncError instanceof Error ? syncError.message : 'Unable to retrieve Moodle SCORM interactions.');
    } finally {
      setIsSyncingMoodle(false);
      setSyncProgress('');
    }
  };

  const syncAllMoodleResults = async () => {
    if (!selectedBatch || !records.length) return;
    setIsSyncingMoodle(true);
    setSyncProgress('Preparing');
    try {
      const courses = await api.getMoodleCourses();
      const quizEntries = (Object.entries(QUIZZES) as Array<[CourseTab, readonly string[]]>).flatMap(([courseName, quizNames]) => quizNames.map((quizName) => ({ courseName, quizName })));
      let batchToSave = selectedBatch;
      const syncedRows: Record<string, UploadedResult[]> = {};
      const failures: string[] = [];

      const gradesByCourse = new Map<number, Array<{ id: string; name: string; email: string; courseName: string; gradeItem: string; grade: string; minimum: number; maximum: number; gradeDateSubmitted: number; gradeDateGraded: number }>>();

      for (let index = 0; index < quizEntries.length; index += 1) {
        const { courseName, quizName } = quizEntries[index];
        setSyncProgress(`${index + 1} of ${quizEntries.length}`);
        try {
          const course = courses.find((item) => compact(item.fullname).includes(compact(courseName)));
          if (!course) throw new Error(`${courseName} was not found in Moodle.`);
          if (!gradesByCourse.has(course.id)) {
            const courseGrades = await api.getMoodleGrades(course.id).catch(() => []);
            gradesByCourse.set(course.id, courseGrades);
          }
          const highestRows = await getMoodleQuizRows(course.id, quizName, QUIZ_QUESTIONS[quizName] || [], {
            cachedGrades: gradesByCourse.get(course.id),
            onChunkProgress: (chunkIndex, totalChunks) => {
              if (totalChunks > 1) setSyncProgress(`${index + 1}/${quizEntries.length} (batch ${chunkIndex}/${totalChunks})`);
            },
          });
          const importedResults = mergeUploadedResults(highestRows, quizName, batchToSave);
          batchToSave = { ...batchToSave, results: { ...batchToSave.results, ...importedResults } };
          syncedRows[quizName] = highestRows;
        } catch {
          failures.push(quizName);
        }
      }

      const syncedCount = quizEntries.length - failures.length;
      if (!syncedCount) throw new Error('No Moodle quizzes contained matching results for this contact batch.');
      batchToSave = { ...batchToSave, updatedAt: new Date().toISOString() };
      const persistedBatch = await api.saveQuizBatch(batchToSave) as QuizBatch;
      setQuizBatches((current) => current.map((batch) => batch.id === persistedBatch.id ? persistedBatch : batch));
      setUploadedResultsByQuiz((current) => ({ ...current, ...syncedRows }));
      if (failures.length) {
        error('Some Moodle quizzes were not synced', `${syncedCount} of ${quizEntries.length} quizzes were saved. No matching attempts were found for: ${failures.join(', ')}.`);
      } else {
        success('All Moodle quizzes synced', `${syncedCount} quizzes were matched by email and saved to this batch.`);
      }
    } catch (syncError) {
      error('Moodle quizzes were not synced', syncError instanceof Error ? syncError.message : 'Unable to retrieve Moodle SCORM interactions.');
    } finally {
      setIsSyncingMoodle(false);
      setSyncProgress('');
    }
  };

  const createBatch = async () => {
    const source = contactBatches.find((batch) => batch.id === selectedContactBatchId);
    if (batchCreationMode === 'contact' && !source) return;
    if (batchCreationMode === 'contact' && quizBatches.some((batch) => batch.sourceContactBatchId === source?.id)) return;
    if (batchCreationMode === 'manual' && !manualBatchName.trim()) return;
    const targetYear = selectedYear ?? (source ? getBatchYear(source) : new Date().getFullYear());
    const batch: QuizBatch = {
      id: `quiz-${Date.now()}`,
      name: batchCreationMode === 'manual' ? manualBatchName.trim() : `${source?.name} Quiz Results`,
      description: batchCreationMode === 'manual' ? manualBatchDescription.trim() || 'Manually created quiz results batch' : `Quiz results from all generated groups in ${source?.name}`,
      sourceContactBatchId: source?.id || null,
      results: batchCreationMode === 'contact'
        ? Object.fromEntries(Array.from(new Map([
          ...(source?.records || []),
          ...(source?.groups || []).flatMap((group: ContactGroup) => group.records),
        ].map((record) => [record.id, record])).values()).map((record) => [record.id, {
          __name: getName(record),
          ...(getEmail(record) !== '-' ? { __email: getEmail(record).trim().toLowerCase() } : {}),
        }]))
        : {},
      updatedAt: new Date().toISOString(),
      year: targetYear,
    };
    setSelectedYear(targetYear);
    setIsSaving(true);
    try {
      await api.saveQuizBatch(batch);
      setQuizBatches((current) => [batch, ...current]);
      selectBatch(batch.id, batch.name);
      setShowAddBatch(false);
      setSelectedContactBatchId('');
      setManualBatchName('');
      setManualBatchDescription('');
      success('Quiz batch created', 'The quiz results batch was saved to the database.');
    } catch (saveError) {
      error('Quiz batch was not created', saveError instanceof Error ? saveError.message : 'Unable to save the quiz batch to the database.');
    } finally {
      setIsSaving(false);
    }
  };

  const saveBatch = async () => {
    if (!selectedBatch) return;
    const importedResults = mergeUploadedResults(uploadedResults);
    const batchToSave: QuizBatch = {
      ...selectedBatch,
      results: { ...selectedBatch.results, ...importedResults },
      updatedAt: new Date().toISOString(),
    };
    setIsSaving(true);
    try {
      const persistedBatch = await api.saveQuizBatch(batchToSave) as QuizBatch;
      setQuizBatches((current) => current.map((batch) => batch.id === persistedBatch.id ? persistedBatch : batch));
      success('Quiz results saved', 'The quiz results were saved successfully.');
    } catch (saveError) {
      error('Quiz results were not saved', saveError instanceof Error ? saveError.message : 'Unable to save quiz results to the database.');
    } finally {
      setIsSaving(false);
    }
  };

  const startEditingDetails = () => {
    if (!selectedBatch) return;
    setEditName(selectedBatch.name);
    setEditDescription(selectedBatch.description);
    setIsEditingDetails(true);
  };

  const saveDetails = async () => {
    if (!selectedBatch) return;
    const previousBatch = selectedBatch;
    const updatedBatch = { ...selectedBatch, name: linkedBatch ? linkedQuizName : selectedBatch.name, description: editDescription.trim() || 'Quiz results batch' };
    setQuizBatches((current) => current.map((batch) => batch.id === selectedBatch.id ? updatedBatch : batch));
    setIsSaving(true);
    try {
      await api.saveQuizBatch(updatedBatch);
      setIsEditingDetails(false);
      success('Quiz batch updated', 'The batch details were saved successfully.');
    } catch (saveError) {
      setQuizBatches((current) => current.map((batch) => batch.id === previousBatch.id ? previousBatch : batch));
      error('Quiz batch was not updated', saveError instanceof Error ? saveError.message : 'Unable to update the quiz batch in the database.');
    } finally {
      setIsSaving(false);
    }
  };

  const deleteBatch = async () => {
    if (!selectedBatch) return;
    setIsSaving(true);
    try {
      await api.deleteQuizBatch(selectedBatch.id);
      setQuizBatches((current) => current.filter((batch) => batch.id !== selectedBatch.id));
      setSelectedId(null);
      localStorage.removeItem('dms_selected_quiz_batch');
      updateBatchPath('/prism/quiz-results', undefined, undefined, true);
      setShowDelete(false);
      success('Quiz batch deleted', 'The quiz results batch was removed from the database.');
    } catch (deleteError) {
      error('Quiz batch was not deleted', deleteError instanceof Error ? deleteError.message : 'Unable to delete the quiz batch from the database.');
    } finally {
      setIsSaving(false);
    }
  };

  const exportAssessment = () => {
    if (!selectedBatch || !isAssessmentQuiz) return;
    const tableRows = displayRecords.map((record) => {
      const stored = getStoredParticipantResult(record);
      const values = stored[selectedQuiz] as QuizValues | undefined;
      const uploaded = uploadedResults.find((row) => personKey(row.name) === personKey(getName(record)));
      return {
        Name: getName(record),
        Group: getGroup(record),
        Email: getEmail(record),
        Score: values?.score || uploaded?.score || getScoreBatchValue(record.id) || '',
        ...Object.fromEntries(questions.map((question) => [
          `Question ${question.number}`,
          (getStoredResponse(stored, question) as string) || uploadedResults.find((row) => personKey(row.name) === personKey(getName(record)) && compact(row.question) === compact(question.sourceIdentifier))?.response || '',
        ])),
      };
    });
    const resultRows = questions.flatMap((question) => {
      const result = questionResults[question.number];
      const choiceCounts = result.choices.reduce<Record<string, number>>((counts, choice) => ({ ...counts, [choice]: 0 }), {});
      displayRecords.forEach((record) => {
        const participantResult = getStoredParticipantResult(record);
        const response = getStoredResponse(participantResult, question);
        const uploadedResponse = uploadedResults.find((row) => personKey(row.name) === personKey(getName(record)) && compact(row.question) === compact(question.sourceIdentifier))?.response;
        const selectedChoice = result.choices.find((choice) => compact(choice) === compact(typeof response === 'string' ? response : uploadedResponse || ''));
        if (selectedChoice) choiceCounts[selectedChoice] += 1;
      });
      const answeredCount = Object.values(choiceCounts).reduce((total, count) => total + count, 0);
      return result.choices.map((choice) => ({
        'Question Number': question.number,
        Question: question.text,
        Choice: choice,
        'People Selected': choiceCounts[choice],
        Percentage: percentage(choiceCounts[choice], answeredCount),
        'Correct Choice': choice === result.correctAnswer ? 'Yes' : 'No',
      }));
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(tableRows), 'Assessment Table');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(resultRows), 'Question Results');
    XLSX.writeFile(workbook, `${selectedBatch.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'quiz-results'}-${selectedQuiz.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.xlsx`);
    success('Assessment exported', 'The table and question results were exported as two Excel sheets.');
  };

  if (selectedBatch) {
    const findUploadedResponse = (name: string, question: Question) => uploadedResults.find((row) => {
      if (personKey(row.name) !== personKey(name)) return false;
      return matchesQuestion(question, row.question);
    })?.response || '';

    const normalizedSearch = participantSearch.trim().toLowerCase();
    const matchesSearch = (record: DataRecord) => {
      if (!normalizedSearch) return true;
      return `${getName(record)} ${getEmail(record)} ${getGroup(record)}`.toLowerCase().includes(normalizedSearch);
    };

    const getParticipantScoreDisplay = (record: DataRecord) => {
      const stored = getStoredParticipantResult(record);
      const values = stored[selectedQuiz] as QuizValues | undefined;
      const uploaded = uploadedResults.find((row) => personKey(row.name) === personKey(getName(record)));
      return values?.score || uploaded?.score || getScoreBatchValue(record.id) || '';
    };

    const selectedQuizNumericScores = uniqueParticipantRecords
      .map((record) => scoreNumber(getParticipantScoreDisplay(record)))
      .filter((value) => Number.isFinite(value));
    const selectedQuizAverage = selectedQuizNumericScores.length
      ? (selectedQuizNumericScores.reduce((total, value) => total + value, 0) / selectedQuizNumericScores.length).toFixed(2)
      : '—';

    const filteredDisplayRecords = displayRecords.filter(matchesSearch);

    const renderGroupedTable = (group: ContactGroup) => {
      const groupRows = group.records.filter(matchesSearch);
      return (
        <section key={group.id} className="paper-sheet overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E6E4DF] bg-[#FAF9F6] px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-[#161614]">{group.name}</h2>
              <span className="rounded-md border border-[#E6E4DF] bg-white px-2 py-0.5 text-[11px] font-medium text-[#57554F] tabular-nums">
                {groupRows.length} {groupRows.length === 1 ? 'participant' : 'participants'}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-[#E6E4DF] bg-[#F4F3EF] text-[#57554F]">
                <tr>
                  <th className="sticky left-0 z-10 border-r border-[#E6E4DF] bg-[#F4F3EF] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57554F] min-w-[200px]">
                    Participant
                  </th>
                  <th className="w-24 border-r border-[#E6E4DF] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57554F]">
                    Score
                  </th>
                  {isAssessmentQuiz ? (
                    questions.map((question) => (
                      <th key={question.sourceIdentifier} className="min-w-[210px] align-top px-4 py-3 font-medium">
                        <span className="inline-block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F6E66]">
                          Q{String(question.number).padStart(2, '0')}
                        </span>
                        <span className="mt-1 block text-[11px] font-normal leading-4 text-[#57554F] line-clamp-3" title={question.text}>
                          {question.text}
                        </span>
                      </th>
                    ))
                  ) : (
                    <>
                      <th className="w-28 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57554F]">Correct</th>
                      <th className="w-28 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57554F]">Wrong</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA] bg-white">
                {groupRows.map((record) => {
                  const stored = getStoredParticipantResult(record);
                  const values = stored[selectedQuiz] as QuizValues | undefined;
                  const scoreText = getParticipantScoreDisplay(record);
                  return (
                    <tr key={record.id} className="group hover:bg-[#FAF9F6] transition-colors">
                      <td className="sticky left-0 z-10 border-r border-[#E6E4DF] bg-white group-hover:bg-[#FAF9F6] px-4 py-3 font-medium text-[#161614] transition-colors">
                        {getName(record)}
                      </td>
                      <td className="border-r border-[#F0EFEA] px-4 py-3 text-right tabular-nums">
                        {scoreText ? (
                          <span className="inline-flex rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-0.5 font-semibold text-[#161614]">
                            {scoreText}
                          </span>
                        ) : (
                          <span className="text-[#9A978F]">—</span>
                        )}
                      </td>
                      {isAssessmentQuiz ? (
                        questions.map((question) => {
                          const responseText = (getStoredResponse(stored, question) as string) || findUploadedResponse(getName(record), question) || '';
                          const correctAnswer = questionResults[question.number]?.correctAnswer;
                          const isCorrect = Boolean(responseText && correctAnswer && compact(responseText) === compact(correctAnswer));
                          return (
                            <td key={question.sourceIdentifier} className="px-4 py-3 align-top leading-5">
                              {responseText ? (
                                <span className={isCorrect ? 'font-medium text-[#0F6E66]' : 'text-[#57554F]'}>
                                  {responseText}
                                </span>
                              ) : (
                                <span className="text-[#9A978F]">—</span>
                              )}
                            </td>
                          );
                        })
                      ) : (
                        <>
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={values?.correct || ''}
                              onChange={(event) => updateResult(record.id, 'correct', event.target.value)}
                              className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white px-2.5 text-xs text-[#161614] tabular-nums focus:border-[#161614] focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={values?.wrong || ''}
                              onChange={(event) => updateResult(record.id, 'wrong', event.target.value)}
                              className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white px-2.5 text-xs text-[#161614] tabular-nums focus:border-[#161614] focus:outline-none"
                            />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
                {groupRows.length === 0 && (
                  <tr>
                    <td colSpan={isAssessmentQuiz ? questions.length + 2 : 4} className="px-5 py-8 text-center text-xs text-[#85827A]">
                      No matching participants in {group.name}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      );
    };

    return (
      <div className="space-y-6">
        {/* Editorial Detail Header */}
        <header className="border-b border-[#E6E4DF] pb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <button
              type="button"
              onClick={() => { setSelectedId(null); localStorage.removeItem('dms_selected_quiz_batch'); updateBatchPath('/prism/quiz-results'); }}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#57554F] hover:text-[#161614] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Quiz Results
            </button>
            {isEditingDetails ? (
              <div className="space-y-2 max-w-md">
                <p className="text-sm font-semibold text-[#161614]">{linkedQuizName}</p>
                <input
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white px-3 text-xs text-[#161614] focus:border-[#161614] focus:outline-none"
                  placeholder="Optional description"
                />
                <div className="flex gap-2">
                  <Button variant="primary" size="sm" onClick={saveDetails}>Save changes</Button>
                  <Button variant="ghost" size="sm" onClick={() => setIsEditingDetails(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E6E4DF] bg-white text-[#161614]">
                  <BookOpenCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-2xl">{linkedQuizName}</h1>
                    <span className="rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-medium text-[#57554F] tabular-nums">
                      {getBatchYear(selectedBatch)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#57554F]">{selectedBatch.description}</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={startEditingDetails} disabled={isEditingDetails || isSaving}>Edit details</Button>
            <Button variant="outline" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setShowDelete(true)} disabled={isSaving}>Delete batch</Button>
            <Button variant="primary" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} onClick={saveBatch} disabled={isSaving}>{isSaving ? 'Saving...' : 'Save results'}</Button>
          </div>
        </header>

        {/* Course Navigation Tabs */}
        <nav className="flex flex-wrap gap-1 border-b border-[#E6E4DF]">
          {Object.keys(QUIZZES).map((tab) => {
            const isTabActive = activeTab === tab && !showAverageScores;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveTab(tab as CourseTab);
                  setSelectedCourse(tab as CourseTab);
                  selectQuiz(QUIZZES[tab as CourseTab][0]);
                  setShowQuestionResults(false);
                  setShowAverageScores(false);
                  updateBatchPath('/prism/quiz-results', linkedQuizName, tab);
                }}
                className={`border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  isTabActive
                    ? 'border-[#161614] text-[#161614] font-semibold'
                    : 'border-transparent text-[#57554F] hover:text-[#161614]'
                }`}
              >
                {tab}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setShowQuestionResults(false);
              setShowAverageScores(true);
              updateBatchPath('/prism/quiz-results', linkedQuizName, 'Average scores');
            }}
            className={`border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
              showAverageScores
                ? 'border-[#161614] text-[#161614] font-semibold'
                : 'border-transparent text-[#57554F] hover:text-[#161614]'
            }`}
          >
            Average scores
          </button>
        </nav>

        {/* Unified Quiz Toolbar + KPI Strip */}
        {!showAverageScores && (
          <div className="space-y-4">
            <section className="paper-sheet overflow-hidden">
              {/* Top Row: Quiz Pills + View Toggle */}
              <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#85827A]">Quiz</span>
                  {QUIZZES[selectedCourse].map((quiz) => (
                    <button
                      key={quiz}
                      type="button"
                      onClick={() => selectQuiz(quiz)}
                      className={`rounded-md px-3 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                        selectedQuiz === quiz
                          ? 'bg-[#161614] text-white'
                          : 'border border-[#E6E4DF] bg-white text-[#57554F] hover:border-[#CFCBC3] hover:text-[#161614]'
                      }`}
                    >
                      {quiz}
                    </button>
                  ))}
                </div>
                <div className="inline-flex shrink-0 self-start rounded-md border border-[#E6E4DF] bg-[#FAF9F6] p-0.5 lg:self-auto">
                  <button
                    type="button"
                    onClick={() => { setShowQuestionResults(false); setShowAverageScores(false); }}
                    className={`rounded-[5px] px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      !showQuestionResults && !showAverageScores
                        ? 'bg-white text-[#161614] shadow-[0_1px_2px_rgba(22,22,20,0.06)]'
                        : 'text-[#57554F] hover:text-[#161614]'
                    }`}
                  >
                    Table
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowQuestionResults(true); setShowAverageScores(false); }}
                    className={`rounded-[5px] px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      showQuestionResults
                        ? 'bg-white text-[#161614] shadow-[0_1px_2px_rgba(22,22,20,0.06)]'
                        : 'text-[#57554F] hover:text-[#161614]'
                    }`}
                  >
                    Question analysis
                  </button>
                </div>
              </div>

              {/* Bottom Row: Search + Sync / Upload / Export */}
              <div className="flex flex-col gap-3 border-t border-[#E6E4DF] bg-[#FAF9F6] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#85827A]" />
                  <input
                    type="text"
                    value={participantSearch}
                    onChange={(event) => setParticipantSearch(event.target.value)}
                    placeholder="Filter participants..."
                    className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white pl-8 pr-3 text-xs text-[#161614] placeholder:text-[#9A978F] focus:border-[#161614] focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {uploadName && (
                    <span className="text-[11px] font-medium text-[#0F6E66]">Loaded: {uploadName}</span>
                  )}
                  {isContactLinkedBatch ? (
                    <>
                      {isAssessmentQuiz && (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isSyncingMoodle && syncProgress === 'Current quiz' ? 'animate-spin' : ''}`} />}
                          onClick={syncMoodleResults}
                          disabled={isSyncingMoodle || isSaving || !records.length}
                        >
                          {isSyncingMoodle && syncProgress === 'Current quiz' ? 'Syncing quiz...' : 'Sync current quiz'}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isSyncingMoodle && syncProgress !== 'Current quiz' ? 'animate-spin' : ''}`} />}
                        onClick={syncAllMoodleResults}
                        disabled={isSyncingMoodle || isSaving || !records.length}
                      >
                        {isSyncingMoodle && syncProgress !== 'Current quiz' ? `Syncing ${syncProgress}...` : 'Sync all quizzes'}
                      </Button>
                    </>
                  ) : (
                    isAssessmentQuiz && (
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#E6E4DF] bg-white px-3 text-xs font-medium text-[#161614] hover:border-[#CFCBC3] hover:bg-[#FAF9F6] transition-colors">
                        <Upload className="h-3.5 w-3.5" /> Upload Excel
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void handleQuizUpload(file);
                            event.currentTarget.value = '';
                          }}
                        />
                      </label>
                    )
                  )}
                  {isAssessmentQuiz && (
                    <Button variant="outline" size="sm" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={exportAssessment}>
                      Export Excel
                    </Button>
                  )}
                </div>
              </div>
            </section>

            {/* Quiet Ledger Summary Bar */}
            <section className="paper-sheet grid grid-cols-1 divide-y divide-[#E6E4DF] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="px-5 py-3.5">
                <p className="text-[11px] font-medium text-[#85827A]">Participants</p>
                <p className="mt-1 text-lg font-semibold text-[#161614] tabular-nums">
                  {uniqueParticipantRecords.length.toLocaleString()}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] font-medium text-[#85827A]">Scored in {selectedQuiz}</p>
                <p className="mt-1 text-lg font-semibold text-[#161614] tabular-nums">
                  {selectedQuizNumericScores.length.toLocaleString()}
                  <span className="ml-1.5 text-xs font-normal text-[#85827A]">
                    / {uniqueParticipantRecords.length}
                  </span>
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] font-medium text-[#85827A]">Quiz Average</p>
                <p className="mt-1 text-lg font-semibold text-[#0F6E66] tabular-nums">
                  {selectedQuizAverage}
                </p>
              </div>
            </section>
          </div>
        )}

        {/* Average Scores View */}
        {showAverageScores && (
          <div className="space-y-5">
            {averageScoresByCourse.map(({ course, scores }) => (
              <section key={course} className="paper-sheet overflow-hidden">
                <div className="border-b border-[#E6E4DF] bg-[#FAF9F6] px-5 py-4">
                  <h2 className="text-sm font-semibold text-[#161614]">{course}</h2>
                  <p className="mt-0.5 text-xs text-[#57554F]">Average scores per quiz across participants</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-xs">
                    <thead className="border-b border-[#E6E4DF] bg-[#F4F3EF] text-[10px] uppercase tracking-[0.12em] text-[#57554F]">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Quiz</th>
                        <th className="px-5 py-3 text-right font-semibold">Average score</th>
                        <th className="px-5 py-3 text-right font-semibold">Participants scored</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EFEA]">
                      {scores.map((score) => score && (
                        <tr key={score.quiz} className="hover:bg-[#FAF9F6] transition-colors">
                          <td className="px-5 py-3.5 font-medium text-[#161614]">{score.quiz}</td>
                          <td className="px-5 py-3.5 text-right font-semibold text-[#0F6E66] tabular-nums">
                            {score.average === null ? '—' : score.average.toFixed(2)}
                          </td>
                          <td className="px-5 py-3.5 text-right text-[#57554F] tabular-nums">{score.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Question Analysis View */}
        {showQuestionResults && isAssessmentQuiz && (
          <section className="space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#161614]">{selectedQuiz} — Question Analysis</h2>
                <p className="mt-0.5 text-xs text-[#57554F]">Answer distribution across {uniqueParticipantRecords.length} participants.</p>
              </div>
              <span className="text-[11px] font-medium text-[#85827A] tabular-nums">{questions.length} questions</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {questions.map((question) => {
                const result = questionResults[question.number];
                const choiceCounts = result.choices.reduce<Record<string, number>>((counts, choice) => {
                  counts[choice] = 0;
                  return counts;
                }, {});
                uniqueParticipantRecords.forEach((record) => {
                  const participantResult = getStoredParticipantResult(record);
                  const response = getStoredResponse(participantResult, question);
                  if (typeof response !== 'string') return;
                  const selectedChoice = result.choices.find((choice) => compact(choice) === compact(response));
                  if (selectedChoice) choiceCounts[selectedChoice] += 1;
                });
                const answeredCount = Object.values(choiceCounts).reduce((total, count) => total + count, 0);
                return (
                  <article key={question.sourceIdentifier} className="paper-sheet p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#85827A]">
                          Question {String(question.number).padStart(2, '0')}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#C9E2DC] bg-[#EEF5F3] px-2 py-0.5 text-[11px] font-semibold text-[#0F6E66] tabular-nums">
                          Correct: {percentage(choiceCounts[result.correctAnswer], answeredCount)}
                        </span>
                      </div>
                      <p className="mt-2.5 text-xs leading-5 text-[#161614]">{question.text}</p>
                    </div>
                    <div className="mt-4 space-y-2.5 border-t border-[#F0EFEA] pt-3.5">
                      {result.choices.map((choice) => {
                        const isCorrectChoice = choice === result.correctAnswer;
                        const count = choiceCounts[choice];
                        const pctNum = answeredCount > 0 ? Math.round((count / answeredCount) * 100) : 0;
                        return (
                          <div key={choice} className="space-y-1">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className={`flex items-center gap-1.5 ${isCorrectChoice ? 'font-semibold text-[#0F6E66]' : 'text-[#57554F]'}`}>
                                {isCorrectChoice && <Check className="h-3 w-3 shrink-0" />}
                                <span>{choice}</span>
                              </span>
                              <span className="whitespace-nowrap text-[11px] font-medium text-[#57554F] tabular-nums">
                                {count} ({pctNum}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F0EFEA]">
                              <div
                                className={`h-full rounded-full transition-all ${isCorrectChoice ? 'bg-[#0F6E66]' : 'bg-[#CFCBC3]'}`}
                                style={{ width: `${pctNum}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Grouped Tables */}
        {!showQuestionResults && !showAverageScores && isContactLinkedBatch && (linkedBatch?.groups?.length || 0) > 0 && (
          <div id="quiz-results-group-tables" className="space-y-5">
            {linkedBatch?.groups?.map(renderGroupedTable)}
          </div>
        )}

        {/* Ungrouped / Manual Table */}
        {!showQuestionResults && !showAverageScores && (
          <div className="paper-sheet overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-[#E6E4DF] bg-[#F4F3EF] text-[#57554F]">
                <tr>
                  <th className="sticky left-0 z-10 border-r border-[#E6E4DF] bg-[#F4F3EF] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] min-w-[200px]">
                    Participant
                  </th>
                  <th className="min-w-[140px] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em]">
                    Group
                  </th>
                  <th className="w-24 border-r border-[#E6E4DF] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.08em]">
                    Score
                  </th>
                  {isAssessmentQuiz ? (
                    questions.map((question) => (
                      <th key={question.sourceIdentifier} className="min-w-[210px] align-top px-4 py-3 font-medium">
                        <span className="inline-block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F6E66]">
                          Q{String(question.number).padStart(2, '0')}
                        </span>
                        <span className="mt-1 block text-[11px] font-normal leading-4 text-[#57554F] line-clamp-3" title={question.text}>
                          {question.text}
                        </span>
                      </th>
                    ))
                  ) : (
                    <>
                      <th className="w-28 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em]">Correct</th>
                      <th className="w-28 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em]">Wrong</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA] bg-white">
                {filteredDisplayRecords.map((record) => {
                  const stored = getStoredParticipantResult(record);
                  const values = stored[selectedQuiz] as QuizValues | undefined;
                  const scoreText = getParticipantScoreDisplay(record);
                  return (
                    <tr key={record.id} className="group hover:bg-[#FAF9F6] transition-colors">
                      <td className="sticky left-0 z-10 border-r border-[#E6E4DF] bg-white group-hover:bg-[#FAF9F6] px-4 py-3 font-medium text-[#161614] transition-colors">
                        {getName(record)}
                      </td>
                      <td className="px-4 py-3 text-[#57554F]">{getGroup(record)}</td>
                      <td className="border-r border-[#F0EFEA] px-4 py-3 text-right tabular-nums">
                        {scoreText ? (
                          <span className="inline-flex rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-0.5 font-semibold text-[#161614]">
                            {scoreText}
                          </span>
                        ) : (
                          <span className="text-[#9A978F]">—</span>
                        )}
                      </td>
                      {isAssessmentQuiz ? (
                        questions.map((question) => {
                          const responseText = (getStoredResponse(stored, question) as string) || findUploadedResponse(getName(record), question) || '';
                          const correctAnswer = questionResults[question.number]?.correctAnswer;
                          const isCorrect = Boolean(responseText && correctAnswer && compact(responseText) === compact(correctAnswer));
                          return (
                            <td key={question.sourceIdentifier} className="px-4 py-3 align-top leading-5">
                              {responseText ? (
                                <span className={isCorrect ? 'font-medium text-[#0F6E66]' : 'text-[#57554F]'}>
                                  {responseText}
                                </span>
                              ) : (
                                <span className="text-[#9A978F]">—</span>
                              )}
                            </td>
                          );
                        })
                      ) : (
                        <>
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={values?.correct || ''}
                              onChange={(event) => updateResult(record.id, 'correct', event.target.value)}
                              className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white px-2.5 text-xs text-[#161614] tabular-nums focus:border-[#161614] focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={values?.wrong || ''}
                              onChange={(event) => updateResult(record.id, 'wrong', event.target.value)}
                              className="h-8 w-full rounded-md border border-[#E6E4DF] bg-white px-2.5 text-xs text-[#161614] tabular-nums focus:border-[#161614] focus:outline-none"
                            />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredDisplayRecords.length === 0 && (
              <div className="px-5 py-14 text-center text-xs text-[#85827A]">
                {normalizedSearch ? 'No matching participants found.' : 'No participants are available in this contact batch.'}
              </div>
            )}
          </div>
        )}
        <ConfirmDialog isOpen={showDelete} onClose={() => setShowDelete(false)} onConfirm={deleteBatch} title="Delete quiz results batch?" description="This removes the quiz results and its participant records from PostgreSQL." confirmLabel="Delete batch" />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">PRISM Workspace</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">Quiz Results</h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">Track correct, wrong, and score values for each quiz and participant.</p>
        </div>
        <div>
          <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setShowAddBatch(true)}>Add quiz results batch</Button>
        </div>
      </header>
      {showAddBatch && <section className="paper-sheet p-5"><div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold text-[#161614]">Add quiz results batch</h2><p className="mt-1 text-xs text-[#57554F]">Start from Contact Database participants or create a batch manually.</p></div><button type="button" onClick={() => setShowAddBatch(false)} aria-label="Close" className="rounded p-1 text-[#85827A] hover:bg-[#F4F3EF] cursor-pointer"><X className="h-4 w-4" /></button></div><div className="mt-4 flex gap-2"><button type="button" onClick={() => setBatchCreationMode('contact')} className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${batchCreationMode === 'contact' ? 'border-[#161614] bg-[#161614] text-white' : 'border-[#E6E4DF] text-[#57554F]'}`}>From Contact Database</button><button type="button" onClick={() => setBatchCreationMode('manual')} className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${batchCreationMode === 'manual' ? 'border-[#161614] bg-[#161614] text-white' : 'border-[#E6E4DF] text-[#57554F]'}`}>Manual batch</button></div>{batchCreationMode === 'contact' ? <label className="mt-4 block max-w-md text-xs font-medium text-[#57554F]">Contact Database batch<select value={selectedContactBatchId} onChange={(event) => setSelectedContactBatchId(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-[#E6E4DF] bg-white px-3 text-xs text-[#161614]"><option value="">Choose a batch</option>{availableContactBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name} ({batch.groups?.length || 0} groups)</option>)}</select></label> : <div className="mt-4 grid max-w-md gap-3"><label className="text-xs font-medium text-[#57554F]">Batch name<input value={manualBatchName} onChange={(event) => setManualBatchName(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-[#E6E4DF] px-3 text-xs text-[#161614]" placeholder="e.g. March 2026 EB Quiz Results" /></label><label className="text-xs font-medium text-[#57554F]">Description<input value={manualBatchDescription} onChange={(event) => setManualBatchDescription(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-[#E6E4DF] px-3 text-xs text-[#161614]" placeholder="Optional description" /></label></div>}<div className="mt-4 flex justify-end"><Button variant="primary" size="sm" onClick={createBatch} disabled={batchCreationMode === 'contact' ? !selectedContactBatchId : !manualBatchName.trim()}>Create quiz results batch</Button></div></section>}
      {(() => {
        const yearMap = new Map<number, QuizBatch[]>();
        quizBatches.forEach((batch) => {
          const y = getBatchYear(batch);
          yearMap.set(y, [...(yearMap.get(y) || []), batch]);
        });
        const yearSummaries: YearFolderSummary[] = Array.from(yearMap.entries()).map(([year, items]) => ({
          year,
          count: items.length,
          latestUpdatedAt: items.reduce<string | undefined>((latest, item) => (
            !latest || item.updatedAt > latest ? item.updatedAt : latest
          ), undefined),
        }));
        const visibleQuizBatches = selectedYear !== null
          ? quizBatches.filter((batch) => getBatchYear(batch) === selectedYear)
          : [];
        return (
          <YearFolderView
            storageKey="dms_prism_quiz_year_folders"
            sectionTitle="Quiz results folders by year"
            sectionDescription="Select a year folder to inspect Executive Briefing and Introductory Course quiz batches."
            itemLabelSingular="quiz batch"
            itemLabelPlural="quiz batches"
            summaries={yearSummaries}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {visibleQuizBatches.map((batch) => (
                <button key={batch.id} type="button" onClick={() => selectBatch(batch.id, batch.name)} className="paper-sheet group flex min-h-[180px] flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer">
                  <div className="flex items-start justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors"><BookOpenCheck className="h-4 w-4" /></div>
                    <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
                  </div>
                  <h3 className="mt-6 text-sm font-semibold text-[#161614]">{batch.name}</h3>
                  <p className="mt-1 text-xs text-[#57554F]">{batch.description}</p>
                  <div className="mt-auto flex items-center justify-between border-t border-[#F0EFEA] pt-3.5 text-[11px] text-[#85827A] tabular-nums">
                    <span>{getBatchYear(batch)}</span>
                    <span>Updated {formatDateTime(batch.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
            {visibleQuizBatches.length === 0 && <div className="rounded-lg border border-dashed border-[#D2CFC8] bg-white px-5 py-14 text-center text-xs text-[#57554F]">No quiz results batches in {selectedYear} yet. Add one from a Contact Database batch.</div>}
          </YearFolderView>
        );
      })()}
    </div>
  );
};
